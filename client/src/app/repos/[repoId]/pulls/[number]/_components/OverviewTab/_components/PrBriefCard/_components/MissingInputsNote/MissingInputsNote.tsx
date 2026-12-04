/* MissingInputsNote — states which inputs the brief was generated without. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { BriefMissingInput } from "@devdigest/shared";
import { missingInputLabelKey } from "../../helpers";
import { s } from "./styles";

export function MissingInputsNote({ items }: { items: BriefMissingInput[] }) {
  const t = useTranslations("brief");
  if (items.length === 0) return null;
  return (
    <div style={s.wrap}>
      <div style={s.title}>{t("missing.title")}</div>
      <ul style={s.list}>
        {items.map((it, i) => {
          const keys = missingInputLabelKey(it);
          const label = t(keys.input);
          const status = t(keys.status);
          return (
            <li key={i}>
              {it.reason
                ? t("missing.lineWithReason", { label, status, reason: it.reason })
                : t("missing.line", { label, status })}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
