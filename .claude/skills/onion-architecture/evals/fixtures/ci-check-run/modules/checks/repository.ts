import { and, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';

export interface RunProgress {
  status: string;
  agentsTotal: number;
  agentsDone: number;
}

export class ChecksRepository {
  constructor(private readonly db: Db) {}

  async progress(workspaceId: string, runId: string): Promise<RunProgress | undefined> {
    const [row] = await this.db
      .select({ status: t.agentRuns.status, agentsTotal: t.agentRuns.agentsTotal, agentsDone: t.agentRuns.agentsDone })
      .from(t.agentRuns)
      .where(and(eq(t.agentRuns.workspaceId, workspaceId), eq(t.agentRuns.id, runId)))
      .limit(1);
    return row;
  }

  async saveCheckRunId(workspaceId: string, runId: string, checkRunId: number): Promise<void> {
    await this.db
      .update(t.agentRuns)
      .set({ checkRunId })
      .where(and(eq(t.agentRuns.workspaceId, workspaceId), eq(t.agentRuns.id, runId)));
  }
}
