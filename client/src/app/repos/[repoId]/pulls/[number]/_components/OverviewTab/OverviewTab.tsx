"use client";

import React from "react";
import { SectionLabel } from "@devdigest/ui";
import type { PrFile, Verdict } from "@devdigest/shared";
import { usePrReviews, usePrRuns } from "@/lib/hooks/reviews";
import { IntentCard } from "../IntentCard";
import { VerdictBanner } from "../VerdictBanner";
import { BlastRadiusBlock } from "./_components/BlastRadiusBlock";
import { PrBriefCard } from "./_components/PrBriefCard";
import { latestCompletedReview } from "./helpers";
import { s } from "./styles";

interface OverviewTabProps {
  prId: string | null;
  prBody: string | null | undefined;
  repoId: string;
  repoFullName: string | null;
  headSha: string;
  files: PrFile[];
  /** Open Files changed at a file (and line). */
  onNavigate: (file: string, line?: number) => void;
}

export function OverviewTab({
  prId,
  prBody,
  repoId,
  repoFullName,
  headSha,
  files,
  onNavigate,
}: OverviewTabProps) {
  const { data: reviews } = usePrReviews(prId);
  const { data: runs } = usePrRuns(prId);
  const latest = React.useMemo(() => latestCompletedReview(reviews, runs), [reviews, runs]);
  const currentFiles = React.useMemo(() => files.map((f) => f.path), [files]);

  return (
    <>
      {prId && (
        <PrBriefCard
          prId={prId}
          currentFiles={currentFiles}
          onNavigate={onNavigate}
          latest={latest}
        >
          <div style={s.columns}>
            <IntentCard prId={prId} />
            <BlastRadiusBlock
              prId={prId}
              repoId={repoId}
              repoFullName={repoFullName}
              headSha={headSha}
            />
          </div>
        </PrBriefCard>
      )}
      {!prId && latest && (
        <VerdictBanner
          verdict={latest.review.verdict as Verdict}
          summary={latest.review.summary}
          score={latest.review.score}
          findingsCount={latest.review.findings.length}
          blockers={latest.blockers}
          agentName={latest.review.agent_name}
          run={latest.run}
        />
      )}
      {prBody && (
        <section>
          <SectionLabel icon="MessageSquare">Description</SectionLabel>
          <div style={s.descriptionBox}>{prBody}</div>
        </section>
      )}
    </>
  );
}
