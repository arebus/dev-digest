/* hooks/onboarding.ts — React Query hooks for the Onboarding Tour.
     GET  /repos/:id/onboarding           → OnboardingTourResponse (stored tour + readiness)
     POST /repos/:id/onboarding/generate  → OnboardingGenerateResponse (never on page open)
     POST /repos/:id/resync               → existing resync (reused for index-reason banners) */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { OnboardingGenerateResponse, OnboardingTourResponse } from "@devdigest/shared";
import { api, ApiError } from "../api";
import { useResyncRepoIntel } from "./repo-intel";

export const onboardingKey = (repoId: string | null | undefined) => ["onboarding", repoId] as const;

/** A real repo id: set and not the "_" placeholder used before a repo is active. */
const isRealId = (id: string | null | undefined): id is string => !!id && id !== "_";

/** Retry only network-level failures; an HTTP error answer is final. */
export function retryNetworkOnly(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError) return false;
  return failureCount < 2;
}

export function useOnboardingTour(repoId: string | null | undefined) {
  return useQuery({
    queryKey: onboardingKey(repoId),
    queryFn: () => api.get<OnboardingTourResponse>(`/repos/${repoId}/onboarding`),
    enabled: isRealId(repoId),
    retry: retryNetworkOnly,
  });
}

export function useGenerateOnboardingTour(repoId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<OnboardingGenerateResponse>(`/repos/${repoId}/onboarding/generate`),
    onSuccess: (data) => {
      qc.setQueryData<OnboardingTourResponse>(onboardingKey(repoId), (prev) =>
        prev ? { ...prev, tour: data.tour } : prev,
      );
      qc.invalidateQueries({ queryKey: onboardingKey(repoId) });
    },
  });
}

export function useResyncForTour(repoId: string | null | undefined) {
  const qc = useQueryClient();
  const resync = useResyncRepoIntel(repoId);
  return {
    ...resync,
    mutate: () =>
      resync.mutate(undefined, {
        onSuccess: () => qc.invalidateQueries({ queryKey: onboardingKey(repoId) }),
      }),
  };
}
