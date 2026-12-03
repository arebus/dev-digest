/* hooks/blast.ts — React Query hook for a PR's blast radius (read from the
   repo-intel index; never calls a model). */
"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import type { BlastRadius } from "@devdigest/shared";

/** How often to refetch while waiting for a reindex to replace degraded data. */
export const BLAST_POLL_MS = 3000;

export const blastKey = (prId: string | null | undefined) => ["pr-blast", prId] as const;

/** With `poll`, refetches for as long as the map stays degraded. */
export function useBlastRadius(prId: string | null | undefined, { poll = false } = {}) {
  return useQuery({
    queryKey: blastKey(prId),
    queryFn: () => api.get<BlastRadius>(`/pulls/${prId}/blast`),
    enabled: !!prId,
    refetchInterval: (query) =>
      poll && query.state.data?.degraded === true ? BLAST_POLL_MS : false,
  });
}
