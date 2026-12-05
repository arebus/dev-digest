/* ShareButton — split button: "Copy link" (with the section in view) plus a menu
   for Markdown copy/download. */
"use client";

import { useTranslations } from "next-intl";
import { Button, Dropdown, Icon } from "@devdigest/ui";
import type { OnboardingTour } from "@devdigest/shared";
import { SECTION_ORDER, type SectionId } from "../../constants";
import { tourToMarkdown, type MarkdownLabels } from "../../helpers";

export function ShareButton({ tour, repoName, activeAnchor }: { tour: OnboardingTour; repoName: string; activeAnchor: SectionId }) {
  const t = useTranslations("onboarding");

  const markdown = () => {
    const sections = Object.fromEntries(SECTION_ORDER.map((id) => [id, t(`sections.${id}`)])) as Record<SectionId, string>;
    const labels: MarkdownLabels = {
      title: t("markdown.title", { repo: repoName }),
      commit: t("markdown.commit"),
      generated: t("markdown.generated"),
      sections,
    };
    return tourToMarkdown(tour, labels);
  };

  const copyLink = () =>
    navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}#${activeAnchor}`);
  const copyMarkdown = () => navigator.clipboard.writeText(markdown());
  const download = () => {
    const url = URL.createObjectURL(new Blob([markdown()], { type: "text/markdown" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `onboarding-${repoName}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: "inline-flex" }}>
      <Button icon="Link" onClick={() => void copyLink()}>
        {t("share.copyLink")}
      </Button>
      <Dropdown
        align="right"
        width={210}
        trigger={
          <button
            type="button"
            aria-label={t("share.more")}
            style={{ padding: "7px 8px", border: "1px solid var(--border-strong)", borderRadius: 6, background: "var(--bg-elevated)", color: "var(--text-primary)", cursor: "pointer" }}
          >
            <Icon.ChevronDown size={14} />
          </button>
        }
        items={[
          { label: t("share.copyMarkdown"), icon: "Copy", onClick: () => void copyMarkdown() },
          { label: t("share.downloadMarkdown"), icon: "Upload", onClick: download },
        ]}
      />
    </div>
  );
}
