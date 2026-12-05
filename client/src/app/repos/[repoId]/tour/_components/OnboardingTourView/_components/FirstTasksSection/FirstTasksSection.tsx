/* FirstTasksSection — rows with title, why, difficulty tag and files (reading-path row style). */
"use client";

import { useTranslations } from "next-intl";
import type { OnboardingTour } from "@devdigest/shared";
import { c } from "../../cardStyles";
import { OpenLink } from "../OpenLink";
import { PathText } from "../PathText";
import { SectionCard } from "../SectionCard";

export function FirstTasksSection({ tour, repoFullName, title }: { tour: OnboardingTour; repoFullName: string; title: string }) {
  const t = useTranslations("onboarding");
  const { items, note } = tour.first_tasks;
  return (
    <SectionCard id="tasks" title={title} icon="CheckCircle" note={note}>
      {items.map((task, n) => (
        <div key={`${n}-${task.title}`} style={c.col}>
          <div style={c.row}>
            <span style={c.num}>{n + 1}</span>
            <strong>{task.title}</strong>
            <span style={c.tag}>{t(`difficulty.${task.difficulty}`)}</span>
          </div>
          <span style={c.muted}>{task.why}</span>
          {task.files.map((f) => (
            <div key={f} style={c.row}>
              <PathText path={f} />
              <OpenLink repoFullName={repoFullName} sha={tour.commit_sha} path={f} />
            </div>
          ))}
        </div>
      ))}
    </SectionCard>
  );
}
