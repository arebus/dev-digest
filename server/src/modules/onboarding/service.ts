import { randomUUID } from 'node:crypto';
import type {
  OnboardingGenerateResponse,
  OnboardingStatusReason,
  OnboardingTour,
  OnboardingTourResponse,
} from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { PromptLog, loadKnownSecrets } from '../../platform/prompt-log.js';
import type { PinoLike } from '../../platform/run-logger.js';
import { AppError, NotFoundError } from '../../platform/errors.js';
import { containedFileExists, listContainedDir, readContainedFile } from '../../platform/contained-read.js';
import { loadPromptTemplate, renderTemplate } from '../../platform/prompts.js';
import { withTimeout } from '../../platform/resilience.js';
import { resolveFeatureModel } from '../settings/feature-models.js';
import {
  COMPOSE_FILES,
  ENV_EXAMPLE,
  LLM_TIMEOUT_MS,
  LOCKFILE_INSTALL,
  MANIFESTS,
  MAX_CRITICAL_PATHS,
  MAX_EXCERPTS,
  MAX_EXCERPT_TOKENS,
  PROMPT,
  README_NAMES,
  SCHEMA_NAME,
  TOUR_LANGUAGE,
} from './constants.js';
import {
  OnboardingLlmOutput,
  applyNotes,
  buildSkeletonSections,
  buildTourMessages,
  chooseCriticalPaths,
  chooseReadingPath,
  classifyLlmError,
  collectLlmPaths,
  describeTourSections,
  groundLlmOutput,
  indexReason,
  isStale,
  sanitizeCommands,
  sanitizeDiagram,
  truncateToTokens,
  type TourPromptInput,
  type TourSections,
} from './helpers.js';
import { OnboardingRepository, type OnboardingStore } from './repository.js';

type ModelChoice = { provider: 'openai' | 'anthropic' | 'openrouter'; model: string };

export class OnboardingService {
  private _repo?: OnboardingStore;
  /** Repos with a generation running in this process (AC-04). */
  private readonly inFlight = new Set<string>();

  constructor(
    private container: Container,
    store?: OnboardingStore,
  ) {
    this._repo = store;
  }

  private get repo(): OnboardingStore {
    return (this._repo ??= new OnboardingRepository(this.container.db));
  }

  private async assertRepo(workspaceId: string, repoId: string) {
    const repo = await this.container.reposRepo.getById(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repo not found');
    return repo;
  }

  /** Stored tour plus readiness. DB + index state + settings only: no file I/O, no LLM. */
  async get(workspaceId: string, repoId: string): Promise<OnboardingTourResponse> {
    const repo = await this.assertRepo(workspaceId, repoId);
    const [state, tour, model] = await Promise.all([
      this.container.repoIntel.getIndexState(repoId),
      this.repo.find(workspaceId, repoId),
      resolveFeatureModel(this.container, workspaceId, 'onboarding'),
    ]);
    return {
      tour,
      readiness: {
        cloned: !!repo.clonePath,
        index_status: state.status,
        files_indexed: state.filesIndexed,
        index_sha: state.lastIndexedSha,
        stale: tour ? isStale(state.lastIndexedSha, tour.index_sha) : false,
        model: { provider: model.provider, model: model.model },
      },
    };
  }

  async generate(
    workspaceId: string,
    repoId: string,
    logger?: PinoLike,
  ): Promise<OnboardingGenerateResponse> {
    const repo = await this.assertRepo(workspaceId, repoId);
    const notReady = () => new AppError('repo_not_ready', 'The repo is not cloned yet.', 409);
    if (!repo.clonePath) throw notReady();
    const clonePath = repo.clonePath;
    const topLevel = await listContainedDir(clonePath);
    if (topLevel.length === 0) throw notReady();

    if (this.inFlight.has(repoId)) {
      throw new AppError(
        'generation_in_progress',
        'A tour generation for this repo is already running.',
        409,
      );
    }
    this.inFlight.add(repoId);
    try {
      let commitSha: string;
      try {
        commitSha = await this.container.git.currentHead({ owner: repo.owner, name: repo.name });
      } catch {
        throw notReady();
      }

      const state = await this.container.repoIntel.getIndexState(repoId);
      const idxReason = indexReason(this.container.config.repoIntelEnabled, state);

      const ranked = await this.container.repoIntel.getTopFilesByRank(repoId, MAX_CRITICAL_PATHS * 2);
      const chains = await this.container.repoIntel.getCriticalPaths(repoId);
      const exists = await existingSet(clonePath, [...ranked, ...chains.flat()]);
      const critical = chooseCriticalPaths(ranked, exists);
      const reading = chooseReadingPath(chains, exists);

      const rootFiles = await readRootFiles(clonePath, topLevel);
      const manifests = MANIFESTS.filter((m) => topLevel.some((e) => e.kind === 'file' && e.name === m));
      const skeleton = () => buildSkeletonSections({ critical, reading, topLevel, manifests, files: rootFiles.keyFiles });

      let mode: 'full' | 'skeleton' = 'skeleton';
      let reasons: OnboardingStatusReason[] = [];
      let sections: TourSections = skeleton();
      let choice: ModelChoice | null = null;
      let dropped = 0;

      if (idxReason) {
        reasons = [idxReason];
      } else {
        const picked = await resolveFeatureModel(this.container, workspaceId, 'onboarding');
        try {
          const llm = await this.container.llm(picked.provider);
          const repoMap = (await this.container.repoIntel.getRepoMap(repoId)).text;
          const excerpts = await this.collectExcerpts(clonePath, rootFiles.readme, rootFiles.manifestTexts, critical);
          const template = renderTemplate(await loadPromptTemplate(PROMPT), { language: TOUR_LANGUAGE });
          const input: TourPromptInput = {
            repoMap,
            critical,
            reading,
            topLevel: topLevel.map((e) => (e.kind === 'dir' ? `${e.name}/` : e.name)),
            excerpts,
          };
          const messages = await this.logPrompt(logger, picked, template, input, [
            ...critical,
            ...reading,
          ]);
          const res = await withTimeout(
            llm.completeStructured({
              model: picked.model,
              schema: OnboardingLlmOutput,
              schemaName: SCHEMA_NAME,
              messages,
              temperature: 0,
              timeoutMs: LLM_TIMEOUT_MS,
            }),
            LLM_TIMEOUT_MS,
          );
          const out = res.data;
          const llmExists = new Set<string>(await existingSet(clonePath, collectLlmPaths(out)));
          for (const p of [...critical, ...reading]) llmExists.add(p);
          const grounded = groundLlmOutput(out, { critical, reading }, llmExists);
          const commands = sanitizeCommands(out.run_commands);
          dropped = grounded.dropped + (out.run_commands.length - commands.length);
          sections = {
            architecture: { body: out.architecture_markdown.trim(), diagram: sanitizeDiagram(out.diagram) },
            critical_paths: { items: grounded.critical },
            reading_path: { items: grounded.reading },
            run_steps: { items: commands },
            first_tasks: { items: grounded.firstTasks },
          };
          mode = 'full';
          choice = { provider: picked.provider, model: picked.model };
        } catch (err) {
          reasons = [classifyLlmError(err)];
        }
      }

      const noted = applyNotes(sections, { mode, indexUsable: idxReason === null });
      const tour: OnboardingTour = {
        mode,
        status_reasons: reasons,
        generated_at: new Date().toISOString(),
        commit_sha: commitSha,
        index_sha: state.lastIndexedSha,
        files_indexed: state.filesIndexed,
        model: choice,
        ...noted,
      };

      const { stored } = await this.repo.saveRespectingFull(repoId, tour);
      logger?.info(
        {
          repoId,
          outcome: mode,
          mode: stored.mode,
          reasons,
          counts: {
            critical: noted.critical_paths.items.length,
            reading: noted.reading_path.items.length,
            run: noted.run_steps.items.length,
            tasks: noted.first_tasks.items.length,
            dropped,
          },
        },
        'onboarding.generated',
      );
      return { tour: stored, attempt: { outcome: mode, status_reasons: reasons } };
    } finally {
      this.inFlight.delete(repoId);
    }
  }

  /** README + manifests + top critical files, at most 8, each cut to the token cap. */
  private async collectExcerpts(
    clonePath: string,
    readme: { path: string; text: string } | null,
    manifestTexts: { path: string; text: string }[],
    critical: string[],
  ): Promise<{ path: string; text: string }[]> {
    const picked: { path: string; text: string }[] = [];
    if (readme) picked.push(readme);
    picked.push(...manifestTexts);
    for (const path of critical) {
      if (picked.length >= MAX_EXCERPTS) break;
      const text = await readContainedFile(clonePath, path);
      if (text !== null && text.trim() !== '') picked.push({ path, text });
    }
    const count = (t: string) => this.container.tokenizer.count(t);
    return picked
      .slice(0, MAX_EXCERPTS)
      .map((e) => ({ path: e.path, text: truncateToTokens(e.text, MAX_EXCERPT_TOKENS, count) }));
  }

  /** Record what the prompt is made of (never repo text), then return the messages. */
  private async logPrompt(
    logger: PinoLike | undefined,
    choice: { provider: string; model: string },
    template: string,
    input: TourPromptInput,
    files: string[],
  ) {
    const mode = this.container.config.promptLog;
    const promptLog = new PromptLog(
      logger,
      mode,
      { correlationId: randomUUID(), feature: 'onboarding', ...choice },
      await loadKnownSecrets(mode, this.container.secrets),
    );
    const countTokens = promptLog.verbose ? (t: string) => this.container.tokenizer.count(t) : undefined;
    promptLog.call(describeTourSections(template, input, countTokens), {
      details: { files },
      previews: [{ label: 'system_template', text: template }],
    });
    promptLog.flush();
    return buildTourMessages(template, input);
  }
}

/** The subset of `paths` that exist as regular files inside the clone. */
async function existingSet(clonePath: string, paths: string[]): Promise<Set<string>> {
  const unique = [...new Set(paths)];
  const checks = await Promise.all(unique.map(async (p) => [p, await containedFileExists(clonePath, p)] as const));
  return new Set(checks.filter(([, ok]) => ok).map(([p]) => p));
}

/** Root-level key files: presence-only for lockfiles/compose/env example, text for manifests. */
async function readRootFiles(
  clonePath: string,
  topLevel: { name: string; kind: 'file' | 'dir' }[],
) {
  const names = new Set(topLevel.filter((e) => e.kind === 'file').map((e) => e.name));
  const keyFiles: Record<string, string> = {};
  for (const n of Object.keys(LOCKFILE_INSTALL)) if (names.has(n)) keyFiles[n] = '';
  for (const n of COMPOSE_FILES) if (names.has(n)) keyFiles[n] = '';
  if (names.has(ENV_EXAMPLE)) keyFiles[ENV_EXAMPLE] = '';

  const manifestTexts: { path: string; text: string }[] = [];
  for (const n of MANIFESTS) {
    if (!names.has(n)) continue;
    const text = await readContainedFile(clonePath, n);
    if (text === null) continue;
    keyFiles[n] = text;
    manifestTexts.push({ path: n, text });
  }
  const readmeName = README_NAMES.find((n) => names.has(n));
  const readmeText = readmeName ? await readContainedFile(clonePath, readmeName) : null;
  const readme = readmeName && readmeText !== null ? { path: readmeName, text: readmeText } : null;
  return { keyFiles, manifestTexts, readme };
}
