import { stat } from 'node:fs/promises';
import type {
  AgentContextDocs,
  ContextDoc,
  ContextDocContent,
  ContextDocList,
  SkillContextDocs,
} from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { AppError, NotFoundError, ValidationError } from '../../platform/errors.js';
import { readContainedFile } from '../../platform/contained-read.js';
import { cloneSyncedAt, walkContainedFiles } from '../../platform/contained-walk.js';
import { ContextDocsRepository } from './repository.js';
import { EXCLUDED_DIRS, MAX_DOC_BYTES, MAX_LISTED_DOCS, RUN_LABEL_FIRST } from './constants.js';
import {
  categoryOf,
  countDocTokens,
  docBody,
  folderOf,
  isBlankText,
  makeGlobMatcher,
  orderRunDocs,
  planInjection,
  projectContextLogLine,
  resolveContextDocsSettings,
} from './helpers.js';
import type {
  AttachedDocs,
  ContextDocsFacade,
  ContextDocsSettings,
  ContextDocsStore,
  PlannedDoc,
  ResolveForRunInput,
  ResolvedRunContext,
} from './types.js';

interface CachedFile {
  size: number;
  mtimeMs: number;
  tokens: number;
  /** false = unreadable / not valid UTF-8 (left out of the list). */
  ok: boolean;
}

interface Listing {
  list: ContextDocList;
  cloneRoot: string;
}

const EXCLUDED = new Set<string>(EXCLUDED_DIRS);

/**
 * Project Context: the document list of a repository clone, per-(agent|skill,
 * repo) attachments, and the documents a review run injects. One instance per
 * container; it owns the per-file token cache (keyed by repo, path, size and
 * mtime) so listing 500 documents re-reads only changed files.
 */
export class ContextDocsService implements ContextDocsFacade {
  private cache = new Map<string, Map<string, CachedFile>>();
  private readonly store: ContextDocsStore;

  constructor(
    private container: Container,
    store?: ContextDocsStore,
  ) {
    this.store = store ?? new ContextDocsRepository(container.db);
  }

  async list(workspaceId: string, repoId: string): Promise<ContextDocList> {
    return (await this.listing(workspaceId, repoId)).list;
  }

  async content(workspaceId: string, repoId: string, path: string): Promise<ContextDocContent> {
    const { list, cloneRoot } = await this.listing(workspaceId, repoId);
    const doc = list.docs.find((d) => d.path === path);
    if (!doc) throw new AppError('document_not_found', 'Document not found', 404);
    const text = await readContainedFile(cloneRoot, path, { maxBytes: MAX_DOC_BYTES, strictUtf8: true });
    if (text === null) throw new AppError('document_not_found', 'Document not found', 404);
    return { path, content: text, tokens: doc.tokens };
  }

  async getAgentDocs(workspaceId: string, agentId: string, repoId: string): Promise<AgentContextDocs> {
    await this.requireAgent(workspaceId, agentId);
    await this.requireRepo(workspaceId, repoId);
    return this.agentDocs(agentId, repoId);
  }

  async setAgentDocs(
    workspaceId: string,
    agentId: string,
    repoId: string,
    paths: string[],
  ): Promise<AgentContextDocs> {
    await this.requireAgent(workspaceId, agentId);
    await this.validatePaths(workspaceId, repoId, paths);
    await this.store.replacePaths('agent', agentId, repoId, workspaceId, paths);
    return this.agentDocs(agentId, repoId);
  }

  async getSkillDocs(workspaceId: string, skillId: string, repoId: string): Promise<SkillContextDocs> {
    await this.requireSkill(workspaceId, skillId);
    await this.requireRepo(workspaceId, repoId);
    return this.skillDocs(skillId, repoId);
  }

  async setSkillDocs(
    workspaceId: string,
    skillId: string,
    repoId: string,
    paths: string[],
  ): Promise<SkillContextDocs> {
    await this.requireSkill(workspaceId, skillId);
    await this.validatePaths(workspaceId, repoId, paths);
    await this.store.replacePaths('skill', skillId, repoId, workspaceId, paths);
    return this.skillDocs(skillId, repoId);
  }

  /**
   * Documents for one run: settings read once, the set resolved once, each
   * document read from the clone (a path that no longer matches the globs
   * still injects when the file is there).
   */
  async resolveForRun(input: ResolveForRunInput): Promise<ResolvedRunContext> {
    const { workspaceId, repo, agentId, agentName, changedPaths } = input;
    const settings = resolveContextDocsSettings(await this.store.settingsRows(workspaceId));
    const own = await this.store.listPaths('agent', agentId, repo.id);
    const inherited = await this.store.inheritedForAgent(agentId, repo.id);
    const refs = orderRunDocs(
      own,
      inherited.map((s) => ({ name: s.skillName, paths: s.paths })),
      agentName,
    );
    if (refs.length === 0) return { bodies: [], trace: null, logLines: [] };

    const logLines: string[] = [];
    let cloneOk = false;
    if (repo.clonePath) {
      cloneOk = await isDirectory(repo.clonePath);
    }
    if (!cloneOk) logLines.push('project context: repository has no clone; attached documents skipped');

    const docs: PlannedDoc[] = [];
    for (const ref of refs) {
      const text = cloneOk
        ? await readContainedFile(repo.clonePath!, ref.path, { maxBytes: MAX_DOC_BYTES, strictUtf8: true })
        : null;
      docs.push({ ...ref, text });
    }

    const plan = planInjection(docs, settings, (s) => this.container.tokenizer.count(s));
    const changed = new Set(changedPaths);
    let skipped = 0;
    let injected = 0;
    for (const d of plan.trace.docs) {
      if (d.status === 'injected' || d.status === 'truncated') {
        injected += 1;
        if (d.status === 'truncated') logLines.push(`project context: ${d.path} truncated to the per-document cap`);
        if (changed.has(d.path)) {
          logLines.push(`project context: PR modifies ${d.path}; injecting the clone version`);
        }
      } else {
        skipped += 1;
        const why =
          d.status === 'skipped_budget'
            ? 'per-run token cap reached'
            : d.status === 'empty'
              ? 'empty'
              : 'missing or unreadable';
        logLines.push(`project context: ${d.path} skipped (${why})`);
      }
    }
    logLines.push(projectContextLogLine(injected, plan.trace.tokens, skipped));

    let cloneSha: string | null = null;
    try {
      cloneSha = await this.container.git.currentHead({ owner: repo.owner, name: repo.name });
    } catch {
      cloneSha = null;
    }
    return { bodies: plan.bodies, trace: { ...plan.trace, clone_sha: cloneSha }, logLines };
  }

  async attachedForRepo(
    workspaceId: string,
    repo: { id: string; clonePath: string | null },
  ): Promise<AttachedDocs> {
    const paths = await this.store.attachedPaths(workspaceId, repo.id);
    const clonePath = repo.clonePath;
    if (!clonePath || !(await isDirectory(clonePath))) {
      return { cloneOk: false, docs: paths.map((path) => ({ path, text: null })) };
    }
    const docs: AttachedDocs['docs'] = [];
    for (const path of paths) {
      docs.push({ path, text: await readContainedFile(clonePath, path, { maxBytes: MAX_DOC_BYTES, strictUtf8: true }) });
    }
    return { cloneOk: true, docs };
  }

  // ---- internals -----------------------------------------------------------

  private async requireAgent(workspaceId: string, agentId: string): Promise<void> {
    if (!(await this.container.agentsRepo.getById(workspaceId, agentId))) throw new NotFoundError('Agent not found');
  }

  private async requireSkill(workspaceId: string, skillId: string): Promise<void> {
    if (!(await this.container.skillsRepo.getById(workspaceId, skillId))) throw new NotFoundError('Skill not found');
  }

  private async requireRepo(workspaceId: string, repoId: string) {
    const repo = await this.container.reposRepo.getById(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repository not found');
    return repo;
  }

  /** Repo exists, a clone exists, and every path is a current document. */
  private async validatePaths(workspaceId: string, repoId: string, paths: string[]): Promise<void> {
    const { list } = await this.listing(workspaceId, repoId);
    const known = new Set(list.docs.map((d) => d.path));
    const unknown = paths.filter((p) => !known.has(p));
    if (unknown.length > 0) throw new ValidationError('Some paths are not project documents', { paths: unknown });
  }

  private async agentDocs(agentId: string, repoId: string): Promise<AgentContextDocs> {
    const [paths, inherited] = await Promise.all([
      this.store.listPaths('agent', agentId, repoId),
      this.store.inheritedForAgent(agentId, repoId),
    ]);
    return {
      agent_id: agentId,
      repo_id: repoId,
      paths,
      inherited: inherited.map((s) => ({ skill_id: s.skillId, skill_name: s.skillName, paths: s.paths })),
    };
  }

  private async skillDocs(skillId: string, repoId: string): Promise<SkillContextDocs> {
    return { skill_id: skillId, repo_id: repoId, paths: await this.store.listPaths('skill', skillId, repoId) };
  }

  private async listing(workspaceId: string, repoId: string): Promise<Listing> {
    const repo = await this.requireRepo(workspaceId, repoId);
    const cloneRoot = repo.clonePath;
    if (!cloneRoot || !(await isDirectory(cloneRoot))) {
      throw new AppError('repo_not_ready', 'Repository has not been cloned yet', 409);
    }
    const settings: ContextDocsSettings = resolveContextDocsSettings(await this.store.settingsRows(workspaceId));
    const matches = makeGlobMatcher(settings.globs);
    const candidates = await walkContainedFiles(cloneRoot, { excludeDirs: EXCLUDED, accept: matches });
    const usedBy = await this.store.usedByCounts(workspaceId, repoId);

    const repoCache = this.cache.get(repoId) ?? new Map<string, CachedFile>();
    const nextCache = new Map<string, CachedFile>();
    const docs: ContextDoc[] = [];
    let truncated = false;

    for (const file of candidates) {
      if (file.size > MAX_DOC_BYTES) continue;
      let entry = repoCache.get(file.path);
      if (!entry || entry.size !== file.size || entry.mtimeMs !== file.mtimeMs) {
        const text = await readContainedFile(cloneRoot, file.path, { maxBytes: MAX_DOC_BYTES, strictUtf8: true });
        entry = {
          size: file.size,
          mtimeMs: file.mtimeMs,
          ok: text !== null,
          tokens:
            text === null || isBlankText(text)
              ? 0
              : countDocTokens(docBody(file.path, text), RUN_LABEL_FIRST, (s) => this.container.tokenizer.count(s)),
        };
      }
      nextCache.set(file.path, entry);
      if (!entry.ok) continue;
      if (docs.length >= MAX_LISTED_DOCS) {
        truncated = true;
        break;
      }
      docs.push({
        path: file.path,
        folder: folderOf(file.path),
        category: categoryOf(file.path),
        size_bytes: file.size,
        tokens: entry.tokens,
        used_by_agents: usedBy.get(file.path) ?? 0,
      });
    }
    this.cache.set(repoId, nextCache);

    const syncedAt = await cloneSyncedAt(cloneRoot);
    let cloneSha: string | null = null;
    try {
      cloneSha = await this.container.git.currentHead({ owner: repo.owner, name: repo.name });
    } catch {
      cloneSha = null;
    }
    return {
      cloneRoot,
      list: {
        repo_id: repoId,
        clone_sha: cloneSha,
        synced_at: syncedAt ? syncedAt.toISOString() : null,
        globs: settings.globs,
        max_doc_tokens: settings.maxDocTokens,
        max_run_tokens: settings.maxRunTokens,
        truncated,
        total_tokens: docs.reduce((n, d) => n + d.tokens, 0),
        docs,
      },
    };
  }
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}
