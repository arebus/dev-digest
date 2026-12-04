/* ContextDocsGate — resolves the active repository's document list for a
   Context tab and renders the no-repo / loading / not-cloned / error states;
   renders `children` only once the list is available. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { ErrorState, Skeleton } from "@devdigest/ui";
import type { ContextDocList } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { useContextDocs } from "@/lib/hooks/context-docs";
import { useActiveRepo } from "@/lib/repo-context";
import { s } from "./styles";

export function ContextDocsGate({
  children,
}: {
  children: (ctx: { repoId: string; list: ContextDocList }) => React.ReactNode;
}) {
  const t = useTranslations("context");
  const { repoId, activeRepo } = useActiveRepo();
  const q = useContextDocs(activeRepo ? repoId : null);

  if (!repoId || !activeRepo) return <div style={s.muted}>{t("agentTab.noRepo")}</div>;
  if (q.isLoading) return <Skeleton height={160} />;
  if (q.isError && q.error instanceof ApiError && q.error.status === 409) {
    return <div style={s.muted}>{t("agentTab.notCloned")}</div>;
  }
  if (q.isError || !q.data) {
    return <ErrorState body={t("agentTab.loadError")} onRetry={() => q.refetch()} />;
  }
  return <>{children({ repoId, list: q.data })}</>;
}
