/* ReviewFocus — "read these first": `file:line — reason`, each opening Files changed. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { ReviewFocusItem } from "@devdigest/shared";
import { PATH_MAX_CHARS } from "../../constants";
import { isInDiff, shortenPath } from "../../helpers";
import { s } from "./styles";

export function ReviewFocus({
  items,
  currentFiles,
  onNavigate,
}: {
  items: ReviewFocusItem[];
  currentFiles: string[];
  onNavigate: (file: string, line?: number) => void;
}) {
  const t = useTranslations("brief");
  return (
    <div>
      <div style={s.head}>
        <h4 style={s.title}>{t("focus.title")}</h4>
        <Badge color="var(--text-secondary)">{t("focus.count", { count: items.length })}</Badge>
      </div>
      {items.length === 0 ? (
        <span style={s.muted}>{t("focus.empty")}</span>
      ) : (
        <ul style={s.list}>
          {items.map((it, i) => {
            const label = `${shortenPath(it.file, PATH_MAX_CHARS)}:${it.line}`;
            const inDiff = isInDiff(it.file, currentFiles);
            return (
              <li key={i} style={s.item}>
                {inDiff ? (
                  <button
                    type="button"
                    className="mono"
                    style={s.link}
                    title={`${it.file}:${it.line}`}
                    onClick={() => onNavigate(it.file, it.line)}
                  >
                    {label}
                  </button>
                ) : (
                  <span className="mono" style={s.plain} title={`${it.file}:${it.line} — ${t("notInDiff")}`}>
                    {label}
                  </span>
                )}
                <span>— {it.reason}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
