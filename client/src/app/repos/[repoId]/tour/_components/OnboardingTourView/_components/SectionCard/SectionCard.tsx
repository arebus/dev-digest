/* SectionCard — one collapsible tour section. Expanded by default; collapse
   state is local to the card. Renders the server-authored `note` verbatim. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, type IconName } from "@devdigest/ui";
import { c } from "../../cardStyles";

export function SectionCard({
  id,
  title,
  icon,
  note,
  children,
}: {
  id: string;
  title: string;
  icon: IconName;
  note: string | null;
  children?: React.ReactNode;
}) {
  const t = useTranslations("onboarding");
  const [open, setOpen] = React.useState(true);
  const I = Icon[icon];
  const Chevron = open ? Icon.ChevronDown : Icon.ChevronRight;
  return (
    <section id={id} style={c.card} aria-label={title}>
      <button
        type="button"
        style={c.head}
        aria-expanded={open}
        aria-label={t(open ? "section.collapse" : "section.expand", { title })}
        onClick={() => setOpen((v) => !v)}
      >
        <span style={c.tile}>
          <I size={15} />
        </span>
        <span style={c.grow}>{title}</span>
        <Chevron size={16} />
      </button>
      {open && (
        <div style={c.body}>
          {children}
          {note && <p style={c.note}>{note}</p>}
        </div>
      )}
    </section>
  );
}
