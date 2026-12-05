/* BriefMeta — generation time, model, tokens in→out and cost. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { PrBrief } from "@devdigest/shared";
import { RunCostBadge } from "@/app/repos/[repoId]/pulls/_components/RunCostBadge";
import { s } from "./styles";

export function BriefMeta({ brief }: { brief: PrBrief }) {
  const t = useTranslations("brief");
  const time = new Date(brief.generated_at).toLocaleString("en-US");
  return (
    <div style={s.row}>
      <span>{t("meta.generated", { time })}</span>
      <span className="mono">{t("meta.model", { model: brief.model })}</span>
      <span className="mono tnum">
        {t("meta.tokens", { tokensIn: brief.tokens_in, tokensOut: brief.tokens_out })}
      </span>
      <RunCostBadge
        variant="inout"
        costUsd={brief.cost_usd}
        tokensIn={brief.tokens_in}
        tokensOut={brief.tokens_out}
      />
    </div>
  );
}
