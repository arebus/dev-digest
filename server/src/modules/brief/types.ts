import type { PrBrief } from '@devdigest/shared';

/** The slice of persistence the service needs. */
export interface BriefStore {
  /** The stored brief of a PR in the workspace; an unparseable row counts as none. */
  find(workspaceId: string, prId: string): Promise<PrBrief | null>;
  /** Replace the PR's stored brief. */
  save(prId: string, brief: PrBrief): Promise<void>;
}
