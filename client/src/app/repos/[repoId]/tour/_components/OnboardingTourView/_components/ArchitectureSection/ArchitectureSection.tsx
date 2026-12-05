/* ArchitectureSection — markdown prose (safe renderer) + optional mermaid diagram.
   A diagram that cannot render falls back to its source in a code block. */
"use client";

import { useTranslations } from "next-intl";
import { Markdown } from "@devdigest/ui";
import type { OnboardingTour } from "@devdigest/shared";
import { MermaidDiagram } from "@/components/mermaid-diagram";
import { githubBlobUrl } from "@/lib/github-urls";
import { c } from "../../cardStyles";
import { tourPaths } from "../../helpers";
import { SectionCard } from "../SectionCard";

export function ArchitectureSection({ tour, repoFullName, title }: { tour: OnboardingTour; repoFullName: string; title: string }) {
  const t = useTranslations("onboarding");
  const { body, diagram, note } = tour.architecture;
  const onNodeClick = (label: string) => {
    if (!tourPaths(tour).has(label)) return;
    window.open(githubBlobUrl(repoFullName, tour.commit_sha, label), "_blank", "noopener,noreferrer");
  };
  return (
    <SectionCard id="architecture" title={title} icon="Boxes" note={note}>
      <Markdown>{body}</Markdown>
      {diagram && (
        <MermaidDiagram
          chart={diagram}
          onNodeClick={onNodeClick}
          fallback={
            <div>
              <p style={c.note}>{t("diagram.fallback")}</p>
              <pre style={c.pre}>
                <code>{diagram}</code>
              </pre>
            </div>
          }
        />
      )}
    </SectionCard>
  );
}
