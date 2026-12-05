/* BriefRisks — the brief's risk rows: severity icon, title, mono file, expandable
   explanation. Text is rendered as React text only. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, SEV } from "@devdigest/ui";
import type { Risk, RiskSeverity } from "@devdigest/shared";
import { disclosureProps } from "@/lib/a11y";
import { PATH_MAX_CHARS } from "../../constants";
import { isInDiff, shortenPath } from "../../helpers";
import { s } from "./styles";

const RISK_SEV = {
  high: SEV.CRITICAL,
  medium: SEV.WARNING,
  low: SEV.SUGGESTION,
} satisfies Record<RiskSeverity, (typeof SEV)["CRITICAL"]>;

function RiskRow({
  risk,
  currentFiles,
  onNavigate,
}: {
  risk: Risk;
  currentFiles: string[];
  onNavigate: (file: string, line?: number) => void;
}) {
  const t = useTranslations("brief");
  const [open, setOpen] = React.useState(false);
  const meta = RISK_SEV[risk.severity];
  const SevIcon = Icon[meta.icon];
  return (
    <li>
      <div {...disclosureProps(open, () => setOpen((o) => !o))} style={s.row}>
        <span role="img" aria-label={t(`risks.severity.${risk.severity}`)} style={{ color: meta.c, display: "inline-flex" }}>
          <SevIcon size={16} />
        </span>
        <span style={s.grow}>
          <span style={s.rowTitle}>{risk.title}</span>
        </span>
        <Icon.ChevronRight
          size={14}
          style={{ transform: open ? "rotate(90deg)" : "none", color: "var(--text-muted)" }}
        />
      </div>
      {risk.file_refs.length > 0 && (
        <div style={s.files}>
          {risk.file_refs.map((file, i) =>
            isInDiff(file, currentFiles) ? (
              <button
                key={i}
                type="button"
                className="mono"
                style={s.link}
                title={file}
                onClick={() => onNavigate(file)}
              >
                {shortenPath(file, PATH_MAX_CHARS)}
              </button>
            ) : (
              <span key={i} className="mono" style={s.path} title={`${file} — ${t("notInDiff")}`}>
                {shortenPath(file, PATH_MAX_CHARS)}
              </span>
            ),
          )}
        </div>
      )}
      {open && <p style={s.explanation}>{risk.explanation}</p>}
    </li>
  );
}

export function BriefRisks({
  risks,
  currentFiles,
  onNavigate,
}: {
  risks: Risk[];
  currentFiles: string[];
  onNavigate: (file: string, line?: number) => void;
}) {
  const t = useTranslations("brief");
  return (
    <div>
      <h4 style={s.title}>{t("risks.title")}</h4>
      {risks.length === 0 ? (
        <span style={s.muted}>{t("risks.empty")}</span>
      ) : (
        <ul style={s.list}>
          {risks.map((r, i) => (
            <RiskRow key={i} risk={r} currentFiles={currentFiles} onNavigate={onNavigate} />
          ))}
        </ul>
      )}
    </div>
  );
}
