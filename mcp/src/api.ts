/** Port to the DevDigest HTTP API and its fetch implementation. */
import type {
  Agent,
  ApiErrorBody,
  BlastRadius,
  ConventionCandidate,
  PullLookup,
  Repo,
  RunDetail,
  RunSummary,
  ReviewRunResponse,
} from '@devdigest/shared';

export const DEFAULT_API_URL = 'http://127.0.0.1:3001';
const DEFAULT_TIMEOUT_MS = 15_000;

export interface DevDigestApi {
  listAgents(): Promise<Agent[]>;
  listRepos(): Promise<Repo[]>;
  /** Pure read: never syncs with GitHub. */
  lookupPull(repoFullName: string, number: number): Promise<PullLookup>;
  /** All runs of a PR, newest first. */
  listPullRuns(prId: string): Promise<RunSummary[]>;
  getRun(runId: string): Promise<RunDetail>;
  startReview(prId: string, agentId: string): Promise<ReviewRunResponse>;
  listConventions(repoId: string): Promise<ConventionCandidate[]>;
  getBlastRadius(prId: string): Promise<BlastRadius>;
}

/** The only error a `DevDigestApi` throws. */
export class ApiError extends Error {
  constructor(
    /** HTTP status; 0 when no response arrived. */
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** No connection to the API at `url`. */
export class ApiUnreachableError extends ApiError {
  constructor(readonly url: string) {
    super(0, 'api_unreachable', `Cannot reach ${url}`);
    this.name = 'ApiUnreachableError';
  }
}

export interface HttpApiOptions {
  baseUrl?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export class HttpDevDigestApi implements DevDigestApi {
  private readonly baseUrl: string;
  private readonly fetch: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options: HttpApiOptions = {}) {
    this.baseUrl = (options.baseUrl || DEFAULT_API_URL).replace(/\/+$/, '');
    this.fetch = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  listAgents() {
    return this.request<Agent[]>('/agents');
  }

  listRepos() {
    return this.request<Repo[]>('/repos');
  }

  lookupPull(repoFullName: string, number: number) {
    const query = new URLSearchParams({ repo: repoFullName, number: String(number) });
    return this.request<PullLookup>(`/pulls/lookup?${query}`);
  }

  listPullRuns(prId: string) {
    return this.request<RunSummary[]>(`/pulls/${encodeURIComponent(prId)}/runs`);
  }

  getRun(runId: string) {
    return this.request<RunDetail>(`/runs/${encodeURIComponent(runId)}`);
  }

  startReview(prId: string, agentId: string) {
    return this.request<ReviewRunResponse>(`/pulls/${encodeURIComponent(prId)}/review`, {
      agentId,
    });
  }

  listConventions(repoId: string) {
    return this.request<ConventionCandidate[]>(`/repos/${encodeURIComponent(repoId)}/conventions`);
  }

  getBlastRadius(prId: string) {
    return this.request<BlastRadius>(`/pulls/${encodeURIComponent(prId)}/blast`);
  }

  /** GET, or POST when a body is given. */
  private async request<T>(path: string, body?: unknown): Promise<T> {
    let status: number;
    let ok: boolean;
    let text: string;
    try {
      const res = await this.fetch(`${this.baseUrl}${path}`, {
        signal: AbortSignal.timeout(this.timeoutMs),
        ...(body === undefined
          ? {}
          : {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(body),
            }),
      });
      ({ status, ok } = res);
      text = await res.text();
    } catch (err) {
      if (err instanceof Error && err.name === 'TimeoutError') {
        throw new ApiError(0, 'timeout', `No response within ${this.timeoutMs / 1000}s`);
      }
      throw new ApiUnreachableError(this.baseUrl);
    }

    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }

    if (!ok) {
      const error = (json as Partial<ApiErrorBody> | undefined)?.error;
      throw new ApiError(
        status,
        error?.code ?? `http_${status}`,
        error?.message ?? 'Request failed',
      );
    }
    if (json === undefined) {
      throw new ApiError(status, 'invalid_response', 'Response is not JSON');
    }
    return json as T;
  }
}
