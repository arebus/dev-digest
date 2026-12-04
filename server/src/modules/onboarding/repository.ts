import { and, eq, sql } from 'drizzle-orm';
import { OnboardingTour } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';

/** The slice of persistence the service needs. */
export interface OnboardingStore {
  find(workspaceId: string, repoId: string): Promise<OnboardingTour | null>;
  saveRespectingFull(
    repoId: string,
    tour: OnboardingTour,
  ): Promise<{ stored: OnboardingTour; replaced: boolean }>;
}

/** Onboarding data-access. Owns the `onboarding` table (one row per repo). */
export class OnboardingRepository implements OnboardingStore {
  constructor(private db: Db) {}

  /** The stored tour of a repo in the workspace; an unparseable row counts as none. */
  async find(workspaceId: string, repoId: string): Promise<OnboardingTour | null> {
    const [row] = await this.db
      .select({ json: t.onboarding.json })
      .from(t.onboarding)
      .innerJoin(t.repos, eq(t.repos.id, t.onboarding.repoId))
      .where(and(eq(t.onboarding.repoId, repoId), eq(t.repos.workspaceId, workspaceId)));
    if (!row) return null;
    const parsed = OnboardingTour.safeParse(row.json);
    return parsed.success ? parsed.data : null;
  }

  /**
   * One atomic upsert: a `full` tour always wins, a `skeleton` only replaces a
   * `skeleton` (or fills an empty slot) and never a stored `full` tour.
   */
  async saveRespectingFull(
    repoId: string,
    tour: OnboardingTour,
  ): Promise<{ stored: OnboardingTour; replaced: boolean }> {
    const generatedAt = new Date(tour.generated_at);
    const written = await this.db
      .insert(t.onboarding)
      .values({ repoId, json: tour, generatedAt })
      .onConflictDoUpdate({
        target: t.onboarding.repoId,
        set: { json: tour, generatedAt },
        setWhere: sql`excluded.json->>'mode' = 'full' OR ${t.onboarding.json}->>'mode' = 'skeleton'`,
      })
      .returning({ repoId: t.onboarding.repoId });
    const replaced = written.length > 0;
    if (replaced) return { stored: tour, replaced };

    const [row] = await this.db
      .select({ json: t.onboarding.json })
      .from(t.onboarding)
      .where(eq(t.onboarding.repoId, repoId));
    const parsed = OnboardingTour.safeParse(row?.json);
    return { stored: parsed.success ? parsed.data : tour, replaced: false };
  }
}
