/* OnThisPage — sticky anchor list of the five sections; the active one is highlighted. */
"use client";

import { useTranslations } from "next-intl";
import { c } from "../../cardStyles";
import { SECTION_ORDER, type SectionId } from "../../constants";

export function OnThisPage({ active, onSelect }: { active: SectionId; onSelect: (id: SectionId) => void }) {
  const t = useTranslations("onboarding");
  return (
    <nav aria-label={t("onThisPage")} style={c.nav}>
      <div style={c.navLabel}>{t("onThisPage")}</div>
      {SECTION_ORDER.map((id) => (
        <a
          key={id}
          href={`#${id}`}
          onClick={() => onSelect(id)}
          aria-current={id === active ? "true" : undefined}
          style={{
            padding: "4px 10px",
            borderLeft: `2px solid ${id === active ? "var(--accent)" : "transparent"}`,
            color: id === active ? "var(--text-primary)" : "var(--text-secondary)",
          }}
        >
          {t(`sections.${id}`)}
        </a>
      ))}
    </nav>
  );
}
