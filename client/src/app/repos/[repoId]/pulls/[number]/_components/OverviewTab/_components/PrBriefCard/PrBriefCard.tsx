/* PrBriefCard — the PR brief: summary, risks, review focus, meta. Reading it never
   calls a model; the buttons do. All model text is rendered as React text nodes. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, ErrorState, SectionLabel, Skeleton } from "@devdigest/ui";
import { usePrBrief, useGenerateBrief } from "@/lib/hooks/brief";
import { ApiError } from "@/lib/api";
import type { Verdict } from "@devdigest/shared";
import { VerdictBanner } from "../../../VerdictBanner";
import type { LatestCompletedReview } from "../../helpers";
import { BriefRisks } from "./_components/BriefRisks";
import { ReviewFocus } from "./_components/ReviewFocus";
import { BriefMeta } from "./_components/BriefMeta";
import { MissingInputsNote } from "./_components/MissingInputsNote";
import { MODEL_UNAVAILABLE_CODE } from "./constants";
import { s } from "./styles";

export function PrBriefCard({
  prId,
  currentFiles,
  onNavigate,
  latest,
  children,
}: {
  prId: string;
  currentFiles: string[];
  onNavigate: (file: string, line?: number) => void;
  /** Latest completed review; drives the verdict banner (summary comes from the brief). */
  latest: LatestCompletedReview | null;
  /** Intent and Blast radius columns, rendered between the banner and Review focus. */
  children?: React.ReactNode;
}) {
  const t = useTranslations("brief");
  const { data, isLoading, isError, refetch } = usePrBrief(prId);
  const generate = useGenerateBrief(prId);
  const brief = data?.brief ?? null;

  const genError = generate.error;
  const genMessage =
    genError instanceof ApiError && genError.code === MODEL_UNAVAILABLE_CODE
      ? t("modelUnavailable")
      : t("generateError");

  const header = brief && (
    <div style={s.headerRight}>
      {data?.stale && (
        <Badge color="var(--warn)" bg="var(--warn-bg)" icon="Clock">
          {t("stale", {
            briefSha: brief.head_sha.slice(0, 7),
            currentSha: data.current_head_sha.slice(0, 7),
          })}
        </Badge>
      )}
      <Button
        kind="ghost"
        size="sm"
        icon="RefreshCw"
        loading={generate.isPending}
        onClick={() => generate.mutate()}
      >
        {t("refresh")}
      </Button>
    </div>
  );

  const genAlert = genError && brief && (
    <div role="alert" style={s.error}>
      <span>{genMessage}</span>
      <Button kind="secondary" size="sm" icon="RefreshCw" onClick={() => generate.mutate()}>
        {t("retry")}
      </Button>
    </div>
  );

  // Top area: the verdict banner (carrying the brief summary once) or a state placeholder.
  let top: React.ReactNode;
  if (isLoading || (!brief && generate.isPending)) {
    top = (
      <div role="status" aria-label={t("loadingLabel")}>
        <Skeleton height={96} />
      </div>
    );
  } else if (isError) {
    top = <ErrorState title={t("loadError")} onRetry={() => refetch()} />;
  } else {
    const summary = brief ? brief.summary : (latest?.review.summary ?? null);
    const banner = latest ? (
      <VerdictBanner
        verdict={latest.review.verdict as Verdict}
        summary={summary}
        score={latest.review.score}
        findingsCount={latest.review.findings.length}
        blockers={latest.blockers}
        agentName={latest.review.agent_name}
        run={latest.run}
      />
    ) : brief ? (
      <div style={s.box}>
        <p style={s.summary}>{brief.summary}</p>
      </div>
    ) : null;
    top = (
      <>
        {banner}
        {!brief && (
          <div style={s.center}>
            <span style={s.muted}>{t("empty")}</span>
            <Button
              kind="secondary"
              size="sm"
              icon="Sparkles"
              loading={generate.isPending}
              onClick={() => generate.mutate()}
            >
              {t("generate")}
            </Button>
            {genError && (
              <span role="alert" style={s.error}>
                {genMessage}
              </span>
            )}
          </div>
        )}
      </>
    );
  }

  return (
    <section>
      <SectionLabel icon="Sparkles" right={header}>
        {t("title")}
      </SectionLabel>
      <div style={s.stack}>
        {genAlert}
        {top}
        {children}
        {brief && !isLoading && !isError && (
          <div style={s.box}>
            <BriefRisks risks={brief.risks.risks} currentFiles={currentFiles} onNavigate={onNavigate} />
            <ReviewFocus items={brief.review_focus} currentFiles={currentFiles} onNavigate={onNavigate} />
            <MissingInputsNote items={brief.missing_inputs} />
            <BriefMeta brief={brief} />
          </div>
        )}
      </div>
    </section>
  );
}
