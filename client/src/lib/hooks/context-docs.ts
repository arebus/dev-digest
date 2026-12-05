/* hooks/context-docs.ts — React Query hooks for Project Context documents
   (per-repo list/content) and the agent/skill attachment lists.
     GET  /repos/:id/context-docs[/content?path=]
     GET|PUT /agents/:id/context-docs?repoId=   GET|PUT /skills/:id/context-docs?repoId=
   Refresh reuses POST /repos/:id/resync, then polls the list until clone_sha moves. */
"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { AgentContextDocs, ContextDocContent, ContextDocList, SkillContextDocs } from "@devdigest/shared";
import { api, ApiError } from "../api";

export const REFRESH_POLL_INTERVAL_MS = 2000;
export const REFRESH_POLL_TIMEOUT_MS = 30_000;

const docsKey = (repoId: string | null | undefined) => ["context-docs", repoId] as const;

/** Only a network failure is worth retrying; a 409 (no clone) or any HTTP error is final. */
const retryNetworkOnly = (count: number, err: unknown) =>
  err instanceof ApiError && err.status === 0 && count < 2;

export function useContextDocs(repoId: string | null | undefined) {
  return useQuery({
    queryKey: docsKey(repoId),
    queryFn: () => api.get<ContextDocList>(`/repos/${repoId}/context-docs`),
    enabled: !!repoId && repoId !== "_",
    retry: retryNetworkOnly,
  });
}

export function useContextDocContent(repoId: string | null | undefined, path: string | null | undefined) {
  return useQuery({
    queryKey: ["context-doc-content", repoId, path],
    queryFn: () =>
      api.get<ContextDocContent>(`/repos/${repoId}/context-docs/content?path=${encodeURIComponent(path ?? "")}`),
    enabled: !!repoId && repoId !== "_" && !!path,
    retry: retryNetworkOnly,
  });
}

/** Poll `fetchList` until clone_sha differs from `before`, or `timeoutMs` passes. */
export async function pollUntilShaChanges(
  fetchList: () => Promise<ContextDocList>,
  before: string | null,
  opts: { intervalMs?: number; timeoutMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): Promise<ContextDocList> {
  const { intervalMs = REFRESH_POLL_INTERVAL_MS, timeoutMs = REFRESH_POLL_TIMEOUT_MS } = opts;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let waited = 0;
  for (;;) {
    await sleep(intervalMs);
    waited += intervalMs;
    const list = await fetchList();
    if (list.clone_sha !== before || waited >= timeoutMs) return list;
  }
}

/** Resync the clone, then reload the list until it reflects the new commit (~30 s max). */
export function useRefreshContextDocs(repoId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const before = qc.getQueryData<ContextDocList>(docsKey(repoId))?.clone_sha ?? null;
      await api.post<{ status: string }>(`/repos/${repoId}/resync`);
      return pollUntilShaChanges(
        () => qc.fetchQuery({ queryKey: docsKey(repoId), queryFn: () => api.get<ContextDocList>(`/repos/${repoId}/context-docs`), staleTime: 0 }),
        before,
      );
    },
    onSuccess: (list) => {
      qc.setQueryData(docsKey(repoId), list);
      qc.invalidateQueries({ queryKey: ["repo-intel-state", repoId] });
    },
  });
}

type AttachmentDocs = { paths: string[] };

/** Optimistic full-list replace for an agent/skill attachment query. */
function useSetAttachments<T extends AttachmentDocs>(opts: {
  key: readonly unknown[];
  url: string;
  repoId: string | null | undefined;
  alsoInvalidate?: readonly (readonly unknown[])[];
}) {
  const qc: QueryClient = useQueryClient();
  return useMutation({
    mutationFn: (paths: string[]) => api.put<T>(opts.url, { paths }),
    onMutate: async (paths: string[]) => {
      await qc.cancelQueries({ queryKey: opts.key });
      const prev = qc.getQueryData<T>(opts.key);
      if (prev) qc.setQueryData<T>(opts.key, { ...prev, paths });
      return { prev };
    },
    onError: (_e, _paths, ctx) => {
      if (ctx?.prev) qc.setQueryData(opts.key, ctx.prev);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: opts.key });
      qc.invalidateQueries({ queryKey: docsKey(opts.repoId) });
      for (const k of opts.alsoInvalidate ?? []) qc.invalidateQueries({ queryKey: [...k] });
    },
  });
}

export function useAgentContextDocs(agentId: string | null | undefined, repoId: string | null | undefined) {
  return useQuery({
    queryKey: ["agent-context-docs", agentId, repoId],
    queryFn: () => api.get<AgentContextDocs>(`/agents/${agentId}/context-docs?repoId=${repoId}`),
    enabled: !!agentId && !!repoId && repoId !== "_",
  });
}

export function useSetAgentContextDocs(agentId: string | null | undefined, repoId: string | null | undefined) {
  return useSetAttachments<AgentContextDocs>({
    key: ["agent-context-docs", agentId, repoId],
    url: `/agents/${agentId}/context-docs?repoId=${repoId}`,
    repoId,
  });
}

export function useSkillContextDocs(skillId: string | null | undefined, repoId: string | null | undefined) {
  return useQuery({
    queryKey: ["skill-context-docs", skillId, repoId],
    queryFn: () => api.get<SkillContextDocs>(`/skills/${skillId}/context-docs?repoId=${repoId}`),
    enabled: !!skillId && !!repoId && repoId !== "_",
  });
}

export function useSetSkillContextDocs(skillId: string | null | undefined, repoId: string | null | undefined) {
  return useSetAttachments<SkillContextDocs>({
    key: ["skill-context-docs", skillId, repoId],
    url: `/skills/${skillId}/context-docs?repoId=${repoId}`,
    repoId,
    // linked agents inherit these documents
    alsoInvalidate: [["agent-context-docs"]],
  });
}
