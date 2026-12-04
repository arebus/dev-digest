/* RunStepsSection — numbered monospace commands (plain text, never executed) with a copy button. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { OnboardingTour } from "@devdigest/shared";
import { c } from "../../cardStyles";
import { COPIED_MS } from "../../constants";
import { SectionCard } from "../SectionCard";

function CommandRow({ n, command }: { n: number; command: string }) {
  const t = useTranslations("onboarding");
  const [copied, setCopied] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
    } catch {
      return;
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), COPIED_MS);
  };
  return (
    <div style={c.cmd}>
      <span style={c.muted}>{n}</span>
      <code className="mono" style={{ flex: 1, fontSize: 12.5, wordBreak: "break-all" }}>
        {command}
      </code>
      <button
        type="button"
        onClick={copy}
        aria-label={t("copyLabel", { n })}
        style={{ ...c.link, marginLeft: 0, background: "transparent", border: "none", cursor: "pointer", display: "inline-flex", gap: 4 }}
      >
        <Icon.Copy size={13} />
        <span role="status">{copied ? t("copied") : t("copy")}</span>
      </button>
    </div>
  );
}

export function RunStepsSection({ tour, title }: { tour: OnboardingTour; title: string }) {
  const { items, note } = tour.run_steps;
  return (
    <SectionCard id="run" title={title} icon="Command" note={note}>
      {items.map((s, i) => (
        <CommandRow key={`${i}-${s.command}`} n={i + 1} command={s.command} />
      ))}
    </SectionCard>
  );
}
