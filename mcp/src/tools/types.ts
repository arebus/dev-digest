import type { DevDigestApi } from '../api.js';
import type { Resolver } from '../resolve.js';

export interface ToolDeps {
  api: DevDigestApi;
  resolver: Resolver;
  now: () => number;
}

export const READ_ONLY = { readOnlyHint: true, idempotentHint: true } as const;
