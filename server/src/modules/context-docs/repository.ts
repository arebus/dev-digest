import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { ContextDocsStore, DocOwnerKind, InheritedDocs } from './types.js';

/**
 * Data access for document attachments (`agent_context_docs`,
 * `skill_context_docs`) plus a read-only view of the workspace settings rows.
 * Callers pass workspace-checked owner ids; every list query is also scoped
 * by the owner/repo pair.
 */
export class ContextDocsRepository implements ContextDocsStore {
  constructor(private db: Db) {}

  async listPaths(kind: DocOwnerKind, ownerId: string, repoId: string): Promise<string[]> {
    if (kind === 'agent') {
      const rows = await this.db
        .select({ path: t.agentContextDocs.path })
        .from(t.agentContextDocs)
        .where(and(eq(t.agentContextDocs.agentId, ownerId), eq(t.agentContextDocs.repoId, repoId)))
        .orderBy(asc(t.agentContextDocs.order));
      return rows.map((r) => r.path);
    }
    const rows = await this.db
      .select({ path: t.skillContextDocs.path })
      .from(t.skillContextDocs)
      .where(and(eq(t.skillContextDocs.skillId, ownerId), eq(t.skillContextDocs.repoId, repoId)))
      .orderBy(asc(t.skillContextDocs.order));
    return rows.map((r) => r.path);
  }

  /** Replace the complete ordered list in one transaction. */
  async replacePaths(
    kind: DocOwnerKind,
    ownerId: string,
    repoId: string,
    workspaceId: string,
    paths: string[],
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      if (kind === 'agent') {
        await tx
          .delete(t.agentContextDocs)
          .where(and(eq(t.agentContextDocs.agentId, ownerId), eq(t.agentContextDocs.repoId, repoId)));
        if (paths.length > 0) {
          await tx
            .insert(t.agentContextDocs)
            .values(paths.map((path, order) => ({ workspaceId, agentId: ownerId, repoId, path, order })));
        }
        return;
      }
      await tx
        .delete(t.skillContextDocs)
        .where(and(eq(t.skillContextDocs.skillId, ownerId), eq(t.skillContextDocs.repoId, repoId)));
      if (paths.length > 0) {
        await tx
          .insert(t.skillContextDocs)
          .values(paths.map((path, order) => ({ workspaceId, skillId: ownerId, repoId, path, order })));
      }
    });
  }

  /** Linked, enabled skills of an agent in link order, with their documents for the repo. */
  async inheritedForAgent(agentId: string, repoId: string): Promise<InheritedDocs[]> {
    const links = await this.db
      .select({ skillId: t.skills.id, skillName: t.skills.name })
      .from(t.agentSkills)
      .innerJoin(t.skills, eq(t.agentSkills.skillId, t.skills.id))
      .where(and(eq(t.agentSkills.agentId, agentId), eq(t.skills.enabled, true)))
      .orderBy(asc(t.agentSkills.order));
    if (links.length === 0) return [];
    const docs = await this.db
      .select({ skillId: t.skillContextDocs.skillId, path: t.skillContextDocs.path })
      .from(t.skillContextDocs)
      .where(
        and(
          eq(t.skillContextDocs.repoId, repoId),
          inArray(
            t.skillContextDocs.skillId,
            links.map((l) => l.skillId),
          ),
        ),
      )
      .orderBy(asc(t.skillContextDocs.order));
    return links.map((l) => ({
      skillId: l.skillId,
      skillName: l.skillName,
      paths: docs.filter((d) => d.skillId === l.skillId).map((d) => d.path),
    }));
  }

  /** path → number of distinct enabled agents that receive it (directly or via a linked enabled skill). */
  async usedByCounts(workspaceId: string, repoId: string): Promise<Map<string, number>> {
    const result = await this.db.execute(sql`
      select path, count(distinct agent_id)::int as n from (
        select acd.path as path, acd.agent_id as agent_id
          from ${t.agentContextDocs} acd
          join ${t.agents} a on a.id = acd.agent_id
         where acd.repo_id = ${repoId} and a.workspace_id = ${workspaceId} and a.enabled = true
        union all
        select scd.path as path, ags.agent_id as agent_id
          from ${t.skillContextDocs} scd
          join ${t.skills} s on s.id = scd.skill_id and s.enabled = true
          join ${t.agentSkills} ags on ags.skill_id = s.id
          join ${t.agents} a on a.id = ags.agent_id
         where scd.repo_id = ${repoId} and a.workspace_id = ${workspaceId} and a.enabled = true
      ) u
      group by path
    `);
    const rows = (Array.isArray(result) ? result : (result as { rows: unknown[] }).rows) as {
      path: string;
      n: number;
    }[];
    return new Map(rows.map((r) => [r.path, Number(r.n)]));
  }

  /** Distinct paths attached to enabled agents (directly or via a linked enabled skill), by path. */
  async attachedPaths(workspaceId: string, repoId: string): Promise<string[]> {
    const result = await this.db.execute(sql`
      select distinct path from (
        select acd.path as path
          from ${t.agentContextDocs} acd
          join ${t.agents} a on a.id = acd.agent_id
         where acd.repo_id = ${repoId} and a.workspace_id = ${workspaceId} and a.enabled = true
        union all
        select scd.path as path
          from ${t.skillContextDocs} scd
          join ${t.skills} s on s.id = scd.skill_id and s.enabled = true
          join ${t.agentSkills} ags on ags.skill_id = s.id
          join ${t.agents} a on a.id = ags.agent_id
         where scd.repo_id = ${repoId} and a.workspace_id = ${workspaceId} and a.enabled = true
      ) u
      order by path
    `);
    const rows = (Array.isArray(result) ? result : (result as { rows: unknown[] }).rows) as { path: string }[];
    return rows.map((r) => r.path);
  }

  async settingsRows(workspaceId: string): Promise<{ key: string; value: unknown }[]> {
    const rows = await this.db
      .select({ key: t.settings.key, value: t.settings.value })
      .from(t.settings)
      .where(eq(t.settings.workspaceId, workspaceId));
    return rows;
  }
}
