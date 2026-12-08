import { and, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { TriageState } from './constants.js';

export interface TriageRecord {
  findingId: string;
  state: TriageState;
}

export class TriageRepository {
  constructor(private readonly db: Db) {}

  async get(workspaceId: string, findingId: string): Promise<TriageRecord | undefined> {
    const [row] = await this.db
      .select({ findingId: t.findingTriage.findingId, state: t.findingTriage.state })
      .from(t.findingTriage)
      .where(and(eq(t.findingTriage.workspaceId, workspaceId), eq(t.findingTriage.findingId, findingId)))
      .limit(1);
    return row as TriageRecord | undefined;
  }

  async setState(workspaceId: string, findingId: string, state: TriageState): Promise<void> {
    await this.db
      .insert(t.findingTriage)
      .values({ workspaceId, findingId, state })
      .onConflictDoUpdate({ target: [t.findingTriage.workspaceId, t.findingTriage.findingId], set: { state } });
  }

  async appendAudit(workspaceId: string, findingId: string, from: TriageState, to: TriageState, userId: string): Promise<void> {
    await this.db.insert(t.findingTriageAudit).values({ workspaceId, findingId, from, to, userId });
  }
}
