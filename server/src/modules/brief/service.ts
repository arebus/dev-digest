import { randomUUID } from 'node:crypto';
import type {
  BriefMissingInput,
  FeatureModelChoice,
  LLMProvider,
  PrBrief,
  PrBriefResponse,
  PrIntentRecord,
  BlastRadius,
} from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import type { PullRow } from '../../db/rows.js';
import { AppError, ConfigError, ExternalServiceError, NotFoundError } from '../../platform/errors.js';
import { loadPromptTemplate } from '../../platform/prompts.js';
import { PromptLog, loadKnownSecrets } from '../../platform/prompt-log.js';
import type { PinoLike } from '../../platform/run-logger.js';
import { withTimeout } from '../../platform/resilience.js';
import { resolveFeatureModel } from '../settings/feature-models.js';
import { classifyFile } from '../reviews/smart-diff/index.js';
import { BRIEF_PROMPT, BRIEF_SCHEMA_NAME, BRIEF_TIMEOUT_MS } from './constants.js';
import {
  BriefExtraction,
  blastFileSet,
  buildBriefInputs,
  buildBriefMessages,
  describeBriefSections,
  finalizeBrief,
  isBriefStale,
  type RawBriefInputs,
} from './helpers.js';
import { BriefRepository } from './repository.js';
import type { BriefStore } from './types.js';

/** One PR file as the brief sees it, whichever source it came from. */
interface BriefFile {
  path: string;
  additions: number;
  deletions: number;
  patch: string | null;
  status: string;
}

/**
 * Generates and serves a PR's brief: one structured model call over metadata only
 * (never diff text), grounded against the PR's files afterwards. One service per
 * app: it owns the single-flight map.
 */
export class BriefService {
  private _store?: BriefStore;
  /** Single-flight: one generation per PR at a time. */
  private inflight = new Map<string, Promise<PrBriefResponse>>();

  constructor(
    private container: Container,
    store?: BriefStore,
  ) {
    this._store = store;
  }

  private get store(): BriefStore {
    return (this._store ??= new BriefRepository(this.container.db));
  }

  private async assertPull(workspaceId: string, prId: string): Promise<PullRow> {
    const pull = await this.container.reviewRepo.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    return pull;
  }

  /** Stored brief plus staleness. DB only: no model, no GitHub. */
  async get(workspaceId: string, prId: string): Promise<PrBriefResponse> {
    const pull = await this.assertPull(workspaceId, prId);
    const brief = await this.store.find(workspaceId, prId);
    return {
      brief,
      stale: brief ? isBriefStale(brief, pull.headSha) : false,
      current_head_sha: pull.headSha,
    };
  }

  async generate(workspaceId: string, prId: string, logger?: PinoLike): Promise<PrBriefResponse> {
    // Tenancy first, so a foreign workspace can never join a running generation.
    const pull = await this.assertPull(workspaceId, prId);
    const running = this.inflight.get(prId);
    if (running) return running;
    const next = this.run(workspaceId, pull, logger).finally(() => this.inflight.delete(prId));
    this.inflight.set(prId, next);
    return next;
  }

  private async run(workspaceId: string, pull: PullRow, logger?: PinoLike): Promise<PrBriefResponse> {
    const headSha = pull.headSha;
    const choice = await resolveFeatureModel(this.container, workspaceId, 'risk_brief');
    const llm = await this.resolveLlm(choice);

    const repo = await this.container.reviewRepo.getRepo(pull.repoId);
    if (!repo) throw new NotFoundError('Repo not found');

    const live = await this.readLive(repo, pull);
    const files = live.files ?? (await this.storedFiles(pull.id));
    const [intent, blast, attached] = await Promise.all([
      this.safe<PrIntentRecord | null>(() => this.container.prIntent.get(workspaceId, pull.id), null),
      this.safe<BlastRadius | null>(() => this.container.blast.getForPull(workspaceId, pull.id, logger), null),
      this.safe(
        () => this.container.contextDocs.attachedForRepo(workspaceId, { id: repo.id, clonePath: repo.clonePath }),
        { cloneOk: false, docs: [] as { path: string; text: string | null }[] },
      ),
    ]);

    const raw: RawBriefInputs = {
      title: live.title ?? pull.title,
      description: live.title === null ? (pull.body ?? null) : live.body,
      linkedIssue: live.linkedIssue,
      githubOk: live.ok,
      intent,
      blast,
      files: files.map((f) => ({
        path: f.path,
        role: classifyFile(f.path),
        additions: f.additions,
        deletions: f.deletions,
        status: f.status,
      })),
      specs: attached.docs,
      cloneOk: attached.cloneOk,
    };
    const { blocks, missing } = buildBriefInputs(raw);

    const template = await loadPromptTemplate(BRIEF_PROMPT);
    const built = buildBriefMessages(template, blocks);
    await this.logPrompt(logger, choice, template, built.blocks, pull.id);

    let result;
    try {
      result = await withTimeout(
        llm.completeStructured({
          model: choice.model,
          schema: BriefExtraction,
          schemaName: BRIEF_SCHEMA_NAME,
          messages: built.messages,
          temperature: 0,
          timeoutMs: BRIEF_TIMEOUT_MS,
        }),
        BRIEF_TIMEOUT_MS,
      );
    } catch (err) {
      throw new ExternalServiceError(`Brief model call failed: ${(err as Error).message.slice(0, 200)}`);
    }

    // Patches are read only now, after the call: nothing derived from them reaches the model.
    const final = finalizeBrief(result.data, {
      diffFiles: new Map(files.map((f) => [f.path, f.patch])),
      blastFiles: blastFileSet(blast),
    });

    const missingInputs = dedupeMissing([...missing, ...built.truncated]);
    const brief: PrBrief = {
      ...final,
      head_sha: headSha,
      generated_at: new Date().toISOString(),
      provider: choice.provider,
      model: result.model || choice.model,
      tokens_in: result.tokensIn,
      tokens_out: result.tokensOut,
      cost_usd: result.costUsd,
      missing_inputs: missingInputs,
      ...(intent
        ? { intent: { intent: intent.intent, in_scope: intent.in_scope, out_of_scope: intent.out_of_scope } }
        : {}),
      ...(blast ? { blast } : {}),
    };
    await this.store.save(pull.id, brief);

    logger?.info(
      {
        prId: pull.id,
        provider: brief.provider,
        model: brief.model,
        headSha,
        tokensIn: brief.tokens_in,
        tokensOut: brief.tokens_out,
        costUsd: brief.cost_usd,
        inputChars: built.userChars,
        missing: missingInputs,
      },
      'brief generated',
    );
    return { brief, stale: false, current_head_sha: headSha };
  }

  private async resolveLlm(choice: FeatureModelChoice): Promise<LLMProvider> {
    try {
      return await this.container.llm(choice.provider);
    } catch (err) {
      if (err instanceof ConfigError) throw new AppError('brief_model_unavailable', err.message, 409);
      throw err;
    }
  }

  /** One live GitHub read (title, body, files with status, linked issue); `ok: false` on any failure. */
  private async readLive(
    repo: { owner: string; name: string },
    pull: PullRow,
  ): Promise<{
    ok: boolean;
    title: string | null;
    body: string | null;
    linkedIssue: { title: string; body: string | null } | null;
    files: BriefFile[] | null;
  }> {
    try {
      const client = await this.container.github();
      const d = await client.getPullRequest({ owner: repo.owner, name: repo.name }, pull.number);
      return {
        ok: true,
        title: d.title,
        body: d.body ?? null,
        linkedIssue: d.linked_issue ? { title: d.linked_issue.title, body: d.linked_issue.body ?? null } : null,
        files: d.files.map((f) => ({
          path: f.path,
          additions: f.additions,
          deletions: f.deletions,
          patch: f.patch ?? null,
          status: f.status ?? 'unknown',
        })),
      };
    } catch {
      return { ok: false, title: null, body: null, linkedIssue: null, files: null };
    }
  }

  private async storedFiles(prId: string): Promise<BriefFile[]> {
    const rows = await this.container.reviewRepo.getPrFiles(prId);
    return rows.map((f) => ({
      path: f.path,
      additions: f.additions,
      deletions: f.deletions,
      patch: f.patch ?? null,
      status: 'unknown',
    }));
  }

  private async safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
    try {
      return await fn();
    } catch {
      return fallback;
    }
  }

  private async logPrompt(
    logger: PinoLike | undefined,
    choice: FeatureModelChoice,
    template: string,
    blocks: Parameters<typeof describeBriefSections>[1],
    prId: string,
  ): Promise<void> {
    const mode = this.container.config.promptLog;
    const promptLog = new PromptLog(
      logger,
      mode,
      { correlationId: randomUUID(), // `PromptLogContext.feature` is a closed union outside this track: reuse the closest label.
        feature: 'intent',
        prId, provider: choice.provider, model: choice.model },
      await loadKnownSecrets(mode, this.container.secrets),
    );
    const countTokens = promptLog.verbose ? (t: string) => this.container.tokenizer.count(t) : undefined;
    promptLog.call(describeBriefSections(template, blocks, countTokens), {
      previews: [{ label: 'system_template', text: template }],
    });
    promptLog.flush();
  }
}

function dedupeMissing(items: BriefMissingInput[]): BriefMissingInput[] {
  const seen = new Set<string>();
  return items.filter((m) => {
    const key = `${m.input}|${m.status}|${m.reason ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
