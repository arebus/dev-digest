/* One changed symbol: callers behind a toggle, impact chips always visible. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import type { DownstreamImpact } from "@devdigest/shared";
import { githubBlobUrl } from "@/lib/github-urls";
import { IMPACT_CHIPS } from "../../constants";
import { s } from "./styles";

interface SymbolImpactProps {
  impact: DownstreamImpact;
  /** Symbol name as shown, e.g. `rateLimit()`. */
  label: string;
  repoFullName: string | null;
  headSha: string;
}

export function SymbolImpact({ impact, label, repoFullName, headSha }: SymbolImpactProps) {
  const t = useTranslations("blast");
  const [open, setOpen] = React.useState(false);
  const Chevron = open ? Icon.ChevronDown : Icon.ChevronRight;
  const chipGroups = [
    { kind: "endpoints", label: t("endpointsLabel"), values: impact.endpoints_affected },
    { kind: "crons", label: t("cronsLabel"), values: impact.crons_affected },
  ] as const;

  return (
    <li style={s.item}>
      <button type="button" style={s.toggle} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Chevron size={14} />
        <Icon.Code size={14} style={s.symbolIcon} />
        <span className="mono" style={s.symbol}>
          {label}
        </span>
        <span style={s.count}>{t("callerCount", { count: impact.callers.length })}</span>
      </button>

      {open && (
        <ul style={s.callers}>
          {impact.callers.map((caller) => {
            const location = `${caller.file}:${caller.line}`;
            return (
              <li key={`${location}:${caller.name}`} style={s.caller}>
                <span aria-hidden style={s.branch} />
                <Icon.CornerDownRight size={13} style={s.callerIcon} />
                <span>
                  <span className="mono" style={s.callerName}>
                    {caller.name}
                  </span>
                  {repoFullName ? (
                    <a
                      className="mono"
                      style={s.link}
                      href={githubBlobUrl(repoFullName, headSha, caller.file, caller.line)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {location}
                    </a>
                  ) : (
                    <span className="mono">{location}</span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {chipGroups.map(
        ({ kind, label, values }) =>
          values.length > 0 && (
            <ul key={kind} aria-label={label} style={s.chips}>
              {values.map((value) => (
                <li key={value}>
                  <Badge {...IMPACT_CHIPS[kind]} mono style={s.chip}>
                    {value}
                  </Badge>
                </li>
              ))}
            </ul>
          ),
      )}
    </li>
  );
}
