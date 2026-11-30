/* BlastRadiusBlock — what a PR can break: changed symbols, their callers and the
   endpoints and cron jobs behind them. Read from the repo-intel index. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon, SectionLabel, Skeleton } from "@devdigest/ui";
import { useBlastRadius } from "@/lib/hooks/blast";
import { useResyncRepoIntel } from "@/lib/hooks/repo-intel";
import { BlastGraph } from "./_components/BlastGraph";
import { SymbolImpact } from "./_components/SymbolImpact";
import { ViewToggle, type BlastView } from "./_components/ViewToggle";
import { STAT_ICONS, STAT_KEYS } from "./constants";
import { blastStats, symbolLabels } from "./helpers";
import { s } from "./styles";

interface BlastRadiusBlockProps {
  prId: string;
  repoId: string;
  repoFullName: string | null;
  headSha: string;
}

export function BlastRadiusBlock({ prId, repoId, repoFullName, headSha }: BlastRadiusBlockProps) {
  const t = useTranslations("blast");
  const [view, setView] = React.useState<BlastView>("tree");
  const resync = useResyncRepoIntel(repoId);
  const { data, isError, refetch } = useBlastRadius(prId, { poll: resync.isSuccess });
  const stats = data && blastStats(data);
  const labels = data && symbolLabels(data);

  const header = data && (
    <div style={s.headerRight}>
      {data.degraded && (
        <Badge color="var(--warn)" bg="var(--warn-bg)" icon="AlertTriangle">
          {t("degraded", { reason: t(`reason.${data.reason ?? "no_data"}`) })}
        </Badge>
      )}
      {data.reason !== "flag_off" && (
        <Button
          kind="ghost"
          size="sm"
          icon="RefreshCw"
          loading={resync.isPending}
          onClick={() => resync.mutate()}
        >
          {t("resync")}
        </Button>
      )}
    </div>
  );

  return (
    <section>
      <SectionLabel icon="Workflow" right={header}>
        {t("title")}
      </SectionLabel>
      <div style={s.box}>
        {data && stats ? (
          <>
            <div style={s.statRow}>
              <ul style={s.stats}>
                {STAT_KEYS.map((key) => {
                  const StatIcon = Icon[STAT_ICONS[key]];
                  return (
                    <li key={key} style={s.stat}>
                      <StatIcon size={14} />
                      <span style={s.statValue}>{stats[key]}</span>{" "}
                      <span>{t(`stat.${key}`, { count: stats[key] })}</span>
                    </li>
                  );
                })}
              </ul>
              <ViewToggle value={view} onChange={setView} />
            </div>
            {view === "graph" ? (
              <BlastGraph blast={data} repoFullName={repoFullName} headSha={headSha} />
            ) : data.downstream.length === 0 ? (
              <span style={s.muted}>{t("noDownstream", { count: stats.symbols })}</span>
            ) : (
              <ul style={s.symbols}>
                {data.downstream.map((impact) => (
                  <SymbolImpact
                    key={impact.symbol}
                    impact={impact}
                    label={labels?.get(impact.symbol) ?? impact.symbol}
                    repoFullName={repoFullName}
                    headSha={headSha}
                  />
                ))}
              </ul>
            )}
          </>
        ) : isError ? (
          <div role="alert" style={s.error}>
            <span style={s.muted}>{t("loadError")}</span>
            <Button kind="secondary" size="sm" icon="RefreshCw" onClick={() => refetch()}>
              {t("retry")}
            </Button>
          </div>
        ) : (
          <Skeleton height={72} />
        )}
      </div>
    </section>
  );
}
