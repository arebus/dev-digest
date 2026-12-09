/* CompareModal — two runs side by side: metric tiles (old → new, delta), config table,
   dataset warning and a plain-text system prompt diff. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Modal, Button, Skeleton } from "@devdigest/ui";
import { useEvalCompare, useEvalRun } from "@/lib/hooks/eval";
import { formatCost, formatPct } from "@/lib/eval-metrics";
import { configRows, lineDiff, type DiffLine } from "./helpers";

const COLORS: Record<DiffLine["type"], string> = { same: "transparent", add: "var(--ok-bg, #052e1c)", del: "var(--crit-bg, #2e0a0a)" };
const PREFIX: Record<DiffLine["type"], string> = { same: "  ", add: "+ ", del: "- " };

function Delta({ points, cost }: { points: number | null; cost?: boolean }) {
  const t = useTranslations("eval");
  if (points == null) return <span>—</span>;
  const up = points > 0;
  const text = cost ? `${Math.abs(points).toFixed(2)}` : t("metrics.deltaPoints", { points: Math.abs(points) });
  return <span style={{ color: points === 0 ? "var(--text-muted)" : up === !!cost ? "var(--crit)" : "var(--ok)" }}>{points === 0 ? "=" : `${up ? "▲" : "▼"} ${text}`}</span>;
}

export function CompareModal({ a, b, onClose }: { a: string; b: string; onClose: () => void }) {
  const t = useTranslations("eval");
  const cmp = useEvalCompare(a, b);
  const data = cmp.data;
  // The compare payload carries run headers only; the prompts come from the run details.
  const runA = useEvalRun(a);
  const runB = useEvalRun(b);
  const promptA = runA.data?.system_prompt;
  const promptB = runB.data?.system_prompt;
  const diff = React.useMemo(
    () => (promptA != null && promptB != null ? lineDiff(promptA, promptB) : []),
    [promptA, promptB],
  );

  return (
    <Modal
      width={860}
      title={data ? t("compare.title", { a: data.a.agent_version, b: data.b.agent_version }) : t("compare.titlePlain")}
      subtitle={t("compare.subtitle")}
      onClose={onClose}
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <Button kind="ghost" onClick={onClose}>
            {t("compare.close")}
          </Button>
        </div>
      }
    >
      <div style={{ padding: 24, display: "grid", gap: 20 }}>
        {cmp.isError ? (
          <div role="alert">{cmp.error instanceof Error ? cmp.error.message : String(cmp.error)}</div>
        ) : !data ? (
          <div role="status" aria-label={t("compare.loading")}>
            <Skeleton height={160} />
          </div>
        ) : (
          <>
            {!data.same_dataset && (
              <div role="alert" style={{ padding: "10px 14px", border: "1px solid var(--crit)", borderRadius: 7, fontSize: 13 }}>
                {t("compare.datasetWarning")}
              </div>
            )}
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              {(
                [
                  ["recall", data.a.metrics?.recall, data.b.metrics?.recall, data.delta.recall],
                  ["precision", data.a.metrics?.precision, data.b.metrics?.precision, data.delta.precision],
                  ["grounding_pass_rate", data.a.metrics?.grounding_pass_rate, data.b.metrics?.grounding_pass_rate, data.delta.grounding_pass_rate],
                ] as const
              ).map(([key, from, to, delta]) => (
                <div key={key} style={{ flex: 1, minWidth: 150, border: "1px solid var(--border)", borderRadius: 9, padding: 14 }}>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{t(`metrics.${key}`)}</div>
                  <div className="tnum" style={{ fontSize: 18, fontWeight: 700 }}>
                    {formatPct(from)} → {formatPct(to)}
                  </div>
                  <Delta points={delta} />
                </div>
              ))}
              <div style={{ flex: 1, minWidth: 150, border: "1px solid var(--border)", borderRadius: 9, padding: 14 }}>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("compare.cost")}</div>
                <div className="tnum" style={{ fontSize: 18, fontWeight: 700 }}>
                  {formatCost(data.a.cost_usd, data.a.cost_partial)} → {formatCost(data.b.cost_usd, data.b.cost_partial)}
                </div>
                <Delta points={data.delta.cost_usd} cost />
              </div>
            </div>
            <table style={{ borderCollapse: "collapse", fontSize: 13 }}>
              <tbody>
                {configRows(data.a, data.b).map((r) => (
                  <tr key={r.key} data-changed={r.changed} style={{ background: r.changed ? "var(--bg-hover)" : undefined, fontWeight: r.changed ? 600 : 400 }}>
                    <th style={{ textAlign: "left", padding: "4px 12px 4px 0", color: "var(--text-muted)" }}>{t(`compare.config.${r.key}`)}</th>
                    <td style={{ padding: "4px 12px" }}>{r.a}</td>
                    <td style={{ padding: "4px 12px" }}>{r.b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>{t("compare.promptDiff")}</div>
              <pre className="mono" style={{ margin: 0, padding: 10, maxHeight: 260, overflow: "auto", fontSize: 12, border: "1px solid var(--border)", borderRadius: 7 }}>
                {diff.map((l, i) => (
                  <div key={i} data-diff={l.type} style={{ background: COLORS[l.type], whiteSpace: "pre-wrap" }}>
                    {PREFIX[l.type]}
                    {l.text}
                  </div>
                ))}
              </pre>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
