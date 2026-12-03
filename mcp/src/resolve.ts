/** Turns the flat tool arguments (`repo`, `pr`, `agent`) into API ids. */
import { ApiError, type DevDigestApi } from './api.js';
import type { Agent, Repo } from '@devdigest/shared';
import { MESSAGES } from './descriptions.js';
import { ToolError } from './errors.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string) => UUID.test(value);

export interface RepoRef {
  id: string;
  fullName: string;
}

export interface PrRef {
  id: string;
  /** What to show back: the PR number, or the uuid the caller passed. */
  label: number | string;
}

const list = (names: string[]) => (names.length > 0 ? names.join(', ') : 'none');

export class Resolver {
  /** Keyed by lower-cased full name and by id; filled for the process lifetime. */
  private readonly repos = new Map<string, RepoRef>();
  private readonly pulls = new Map<string, string>();

  constructor(private readonly api: DevDigestApi) {}

  clearCache(): void {
    this.repos.clear();
    this.pulls.clear();
  }

  async repo(input: string): Promise<RepoRef> {
    const key = input.trim().toLowerCase();
    const cached = this.repos.get(key);
    if (cached) return cached;

    const repos = await this.api.listRepos();
    for (const repo of repos) this.remember(repo);

    const found = this.repos.get(key);
    if (found) return found;
    throw new ToolError(MESSAGES.repo_not_found(input, list(repos.map((r) => r.full_name))));
  }

  async pull(repo: RepoRef, input: number | string): Promise<PrRef> {
    const value = String(input).trim();
    if (isUuid(value)) return { id: value, label: value };

    const number = /^\d+$/.test(value) ? Number(value) : NaN;
    if (!Number.isSafeInteger(number) || number < 1) {
      throw new ToolError(MESSAGES.pr_not_found(value, repo.fullName));
    }

    const key = `${repo.id}#${number}`;
    let id = this.pulls.get(key);
    if (!id) {
      id = await this.lookup(repo, number);
      this.pulls.set(key, id);
    }
    return { id, label: number };
  }

  /**
   * By id, then exact name, then unique name prefix (case-insensitive). Not
   * cached: agents get renamed and disabled while the server is running.
   */
  async agent(input: string): Promise<Agent> {
    const key = input.trim().toLowerCase();
    const agents = await this.api.listAgents();
    const exact =
      agents.find((a) => a.id.toLowerCase() === key) ??
      agents.find((a) => a.name.toLowerCase() === key);
    if (exact) return exact;

    const byPrefix = key ? agents.filter((a) => a.name.toLowerCase().startsWith(key)) : [];
    if (byPrefix.length === 1) return byPrefix[0]!;

    throw new ToolError(
      MESSAGES.agent_not_found(input, list(agents.filter((a) => a.enabled).map((a) => a.name))),
    );
  }

  private remember(repo: Repo): void {
    const ref = { id: repo.id, fullName: repo.full_name };
    this.repos.set(repo.full_name.toLowerCase(), ref);
    this.repos.set(repo.id.toLowerCase(), ref);
  }

  private async lookup(repo: RepoRef, number: number): Promise<string> {
    try {
      return (await this.api.lookupPull(repo.fullName, number)).pr_id;
    } catch (err) {
      if (err instanceof ApiError && err.code === 'pr_not_found') {
        throw new ToolError(MESSAGES.pr_not_found(number, repo.fullName));
      }
      if (err instanceof ApiError && err.code === 'repo_not_found') {
        // The cached repo is gone: forget it and report what exists now.
        this.clearCache();
        const repos = await this.api.listRepos();
        throw new ToolError(
          MESSAGES.repo_not_found(repo.fullName, list(repos.map((r) => r.full_name))),
        );
      }
      throw err;
    }
  }
}
