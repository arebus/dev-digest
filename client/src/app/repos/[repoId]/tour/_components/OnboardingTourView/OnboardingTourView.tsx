/* OnboardingTourView — /repos/:repoId/tour. Stored tour + readiness; a generation
   only ever starts from an explicit click (never on page open). */
"use client";

import React from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { ApiError } from "@/lib/api";
import { relativeAgo } from "@/lib/context-docs";
import { useGenerateOnboardingTour, useOnboardingTour, useResyncForTour } from "@/lib/hooks/onboarding";
import { useActiveRepo } from "@/lib/repo-context";
import { SKELETON_ROWS } from "./constants";
import { generateErrorKey, subtitleSha } from "./helpers";
import { s } from "./styles";
import { useActiveSection } from "./useActiveSection";
import { ArchitectureSection } from "./_components/ArchitectureSection";
import { CriticalPathsSection } from "./_components/CriticalPathsSection";
import { FirstTasksSection } from "./_components/FirstTasksSection";
import { OnThisPage } from "./_components/OnThisPage";
import { ReadingPathSection } from "./_components/ReadingPathSection";
import { RunStepsSection } from "./_components/RunStepsSection";
import { ShareButton } from "./_components/ShareButton";
import { TourBanners } from "./_components/TourBanners";

export function OnboardingTourView() {
  const t = useTranslations("onboarding");
  const { repoId } = useParams<{ repoId: string }>();
  const { activeRepo } = useActiveRepo();
  const noRepo = !repoId || repoId === "_" || !activeRepo;
  const q = useOnboardingTour(noRepo ? null : repoId);
  const gen = useGenerateOnboardingTour(repoId);
  const resync = useResyncForTour(repoId);

  const data = q.data;
  const tour = data?.tour ?? null;
  const showTour = !noRepo && !!data && data.readiness.cloned && !!tour;
  const [active, selectSection] = useActiveSection(showTour);

  const crumb = activeRepo ? [{ label: activeRepo.full_name }, { label: t("title") }] : [{ label: t("title") }];
  const repoFullName = activeRepo?.full_name ?? "";
  const repoName = repoFullName.split("/").pop() ?? repoFullName;

  const generate = () => gen.mutate();
  const genError = gen.error ? (
    <div role="alert" style={s.error}>
      {t(`errors.${generateErrorKey(gen.error)}`, { message: gen.error instanceof ApiError ? gen.error.message : "" })}
    </div>
  ) : null;

  let body: React.ReactNode;
  if (noRepo) {
    body = <EmptyState icon="Workflow" title={t("selectRepo.title")} body={t("selectRepo.body")} />;
  } else if (q.isLoading) {
    body = (
      <div role="status" style={{ ...s.state, display: "flex", flexDirection: "column", gap: 10 }}>
        {Array.from({ length: SKELETON_ROWS }, (_, i) => (
          <Skeleton key={i} height={28} />
        ))}
      </div>
    );
  } else if (q.isError || !data) {
    body = (
      <ErrorState
        title={t("loadError.title")}
        body={q.error instanceof ApiError ? q.error.message : undefined}
        onRetry={() => q.refetch()}
      />
    );
  } else if (!data.readiness.cloned) {
    body = (
      <div style={s.center}>
        <EmptyState icon="GitBranch" title={t("notCloned.title")} body={t("notCloned.body")} />
        <Button kind="primary" disabled>
          {t("generate.cta", { model: `${data.readiness.model.provider}/${data.readiness.model.model}` })}
        </Button>
      </div>
    );
  } else if (!tour) {
    body = (
      <>
        {genError}
        <EmptyState
          icon="Workflow"
          title={t("empty.title")}
          body={t("empty.body")}
          cta={t("generate.cta", { model: `${data.readiness.model.provider}/${data.readiness.model.model}` })}
          onCta={generate}
          ctaLoading={gen.isPending}
        />
      </>
    );
  } else {
    const ago = relativeAgo(tour.generated_at);
    const agoText = ago ? t(`ago.${ago.key}`, { count: ago.count }) : "";
    const titles = (id: "architecture" | "critical" | "run" | "reading" | "tasks") => t(`sections.${id}`);
    body = (
      <>
        <div style={s.header}>
          <div>
            <h1 style={s.title}>{t.rich("header.title", {
                repo: repoName,
                name: (chunks) => (
                  <span className="mono" style={s.repoName}>
                    {chunks}
                  </span>
                ),
              })}</h1>
            <p style={s.subtitle}>
              {t("header.subtitle", { files: tour.files_indexed, sha: subtitleSha(tour), ago: agoText })}
            </p>
          </div>
          <div style={s.actions}>
            <Button icon="RefreshCw" loading={gen.isPending} onClick={generate}>
              {gen.isPending ? t("regenerating") : t("regenerate")}
            </Button>
            <ShareButton tour={tour} repoName={repoName} activeAnchor={active} />
          </div>
        </div>
        {gen.isPending && (
          <div role="status" style={s.progress}>
            {t("progress")}
          </div>
        )}
        {genError}
        <div style={s.layout}>
          <OnThisPage active={active} onSelect={selectSection} />
          <div style={s.main}>
            <TourBanners
              tour={tour}
              readiness={data.readiness}
              attempt={gen.data?.attempt}
              regenerating={gen.isPending}
              resyncing={resync.isPending}
              onRegenerate={generate}
              onResync={() => resync.mutate()}
            />
            <ArchitectureSection tour={tour} repoFullName={repoFullName} title={titles("architecture")} />
            <CriticalPathsSection tour={tour} repoFullName={repoFullName} title={titles("critical")} />
            <RunStepsSection tour={tour} title={titles("run")} />
            <ReadingPathSection tour={tour} title={titles("reading")} />
            <FirstTasksSection tour={tour} repoFullName={repoFullName} title={titles("tasks")} />
          </div>
        </div>
      </>
    );
  }

  return (
    <AppShell crumb={crumb}>
      <div style={s.page}>
        {!showTour && (
          <div style={s.header}>
            <h1 style={s.title}>{t("title")}</h1>
          </div>
        )}
        {body}
      </div>
    </AppShell>
  );
}
