/* ViewToggle — segmented control: symbol list vs graph. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { VIEW_OPTIONS } from "./constants";
import type { BlastView } from "./types";
import { s, optionFor } from "./styles";

export function ViewToggle({
  value,
  onChange,
}: {
  value: BlastView;
  onChange: (view: BlastView) => void;
}) {
  const t = useTranslations("blast");
  return (
    <div role="group" aria-label={t("view.label")} style={s.group}>
      {VIEW_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          style={optionFor(value === option.value)}
        >
          {t(option.labelKey)}
        </button>
      ))}
    </div>
  );
}
