/**
 * Project Context facade — the single interface other modules code against
 * (`container.contextDocs`).
 */
import type {
  AgentContextDocs,
  ContextDocContent,
  ContextDocList,
  ProjectContextTrace,
  SkillContextDocs,
} from '@devdigest/shared';

export interface ContextDocsSettings {
  globs: string[];
  maxDocTokens: number;
  maxRunTokens: number;
}

export type DocSource = { kind: 'agent' | 'skill'; name: string };

export interface RunDocRef {
  path: string;
  source: DocSource;
}

/** A document of a run with the text read from the clone (null = missing/unreadable). */
export interface PlannedDoc extends RunDocRef {
  text: string | null;
}

export interface ResolveForRunInput {
  workspaceId: string;
  repo: { id: string; owner: string; name: string; clonePath: string | null };
  agentId: string;
  agentName: string;
  /** Paths the PR's diff changes. */
  changedPaths: string[];
}

export interface ResolvedRunContext {
  /** Document bodies (path line + text) in injection order; the engine wraps each as an untrusted block. */
  bodies: string[];
  /** Null when no document is attached. */
  trace: ProjectContextTrace | null;
  /** Live Log info lines; they carry paths and counts only. */
  logLines: string[];
}

export interface ContextDocsFacade {
  list(workspaceId: string, repoId: string): Promise<ContextDocList>;
  content(workspaceId: string, repoId: string, path: string): Promise<ContextDocContent>;
  getAgentDocs(workspaceId: string, agentId: string, repoId: string): Promise<AgentContextDocs>;
  setAgentDocs(workspaceId: string, agentId: string, repoId: string, paths: string[]): Promise<AgentContextDocs>;
  getSkillDocs(workspaceId: string, skillId: string, repoId: string): Promise<SkillContextDocs>;
  setSkillDocs(workspaceId: string, skillId: string, repoId: string, paths: string[]): Promise<SkillContextDocs>;
  resolveForRun(input: ResolveForRunInput): Promise<ResolvedRunContext>;
  /**
   * Union of the documents attached to the workspace's enabled agents (directly or
   * through a linked, enabled skill) for one repo, by path, read from the clone.
   */
  attachedForRepo(
    workspaceId: string,
    repo: { id: string; clonePath: string | null },
  ): Promise<AttachedDocs>;
}

export interface AttachedDocs {
  /** False when the repo has no usable clone: no file was read. */
  cloneOk: boolean;
  /** Ordered by path; `text` is null when the file is missing or unreadable. */
  docs: { path: string; text: string | null }[];
}

export type DocOwnerKind = 'agent' | 'skill';

export interface InheritedDocs {
  skillId: string;
  skillName: string;
  paths: string[];
}

/** What the service needs from storage (implemented by `ContextDocsRepository`). */
export interface ContextDocsStore {
  listPaths(kind: DocOwnerKind, ownerId: string, repoId: string): Promise<string[]>;
  replacePaths(kind: DocOwnerKind, ownerId: string, repoId: string, workspaceId: string, paths: string[]): Promise<void>;
  inheritedForAgent(agentId: string, repoId: string): Promise<InheritedDocs[]>;
  usedByCounts(workspaceId: string, repoId: string): Promise<Map<string, number>>;
  /** Distinct paths attached to enabled agents of the workspace for the repo, ordered by path. */
  attachedPaths(workspaceId: string, repoId: string): Promise<string[]>;
  settingsRows(workspaceId: string): Promise<{ key: string; value: unknown }[]>;
}
