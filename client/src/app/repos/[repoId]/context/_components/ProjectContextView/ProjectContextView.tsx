/* ProjectContextView — read-only browser of the repository clone's project
   documents: grouped list + filter, rendered preview with token count and
   "Used by N agents", an "Indexed" footer and a clone refresh. */
"use client";

import React from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { ApiError } from "@/lib/api";
import { useContextDocs, useRefreshContextDocs } from "@/lib/hooks/context-docs";
import { useActiveRepo } from "@/lib/repo-context";
import { SKELETON_ROWS } from "./constants";
import { ContextFooter } from "./_components/ContextFooter";
import { DocList } from "./_components/DocList";
import { DocPreview } from "./_components/DocPreview";
import { s } from "./styles";

export function ProjectContextView() {
  const t = useTranslations("context");
  const { repoId } = useParams<{ repoId: string }>();
  const { activeRepo } = useActiveRepo();
  const noRepo = !repoId || repoId === "_" || !activeRepo;
  const q = useContextDocs(noRepo ? null : repoId);
  const refresh = useRefreshContextDocs(repoId);
  const [selectedPath, setSelectedPath] = React.useState<string | null>(null);

  const crumb = activeRepo ? [{ label: activeRepo.full_name }, { label: t("title") }] : [{ label: t("title") }];

  const header = (
    <div style={s.header}>
      <h1 style={s.title}>{t("title")}</h1>
      <p style={s.subtitle}>{t("page.subtitle")}</p>
    </div>
  );

  let body: React.ReactNode;
  const list = q.data;
  if (noRepo) {
    body = <EmptyState icon="FileText" title={t("selectRepo.title")} body={t("selectRepo.body")} />;
  } else if (q.isLoading) {
    body = (
      <div style={{ ...s.state, display: "flex", flexDirection: "column", gap: 10 }}>
        {Array.from({ length: SKELETON_ROWS }, (_, i) => (
          <Skeleton key={i} height={28} />
        ))}
      </div>
    );
  } else if (q.isError && q.error instanceof ApiError && q.error.status === 409) {
    body = <EmptyState icon="GitBranch" title={t("notCloned.title")} body={t("notCloned.body")} />;
  } else if (q.isError || !list) {
    body = (
      <ErrorState
        title={t("loadError.title")}
        body={q.error instanceof ApiError ? q.error.message : undefined}
        onRetry={() => q.refetch()}
      />
    );
  } else if (list.docs.length === 0) {
    body = (
      <EmptyState
        icon="FileText"
        title={t("empty.title")}
        body={
          <>
            {t("empty.body")}
            <div className="mono" style={s.globs}>
              {list.globs.join("  ")}
            </div>
          </>
        }
      />
    );
  } else {
    const selected = list.docs.find((d) => d.path === selectedPath) ?? list.docs[0]!;
    body = (
      <>
        {list.truncated && (
          <div role="status" style={s.notice}>
            {t("list.truncated", { count: list.docs.length })}
          </div>
        )}
        <div style={s.main}>
          <DocList docs={list.docs} selectedPath={selected.path} onSelect={setSelectedPath} />
          <DocPreview repoId={repoId} doc={selected} />
        </div>
      </>
    );
  }

  return (
    <AppShell crumb={crumb}>
      <div style={s.page}>
        {header}
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>{body}</div>
        {!noRepo && list && (
          <ContextFooter
            list={list}
            refreshing={refresh.isPending}
            error={refresh.error instanceof Error ? refresh.error.message : null}
            onRefresh={() => refresh.mutate()}
          />
        )}
      </div>
    </AppShell>
  );
}
