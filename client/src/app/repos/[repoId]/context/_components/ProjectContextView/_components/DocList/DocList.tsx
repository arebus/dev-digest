/* DocList — documents grouped by category with a name/path filter; long paths
   are shortened with the full path in the tooltip. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { ContextDoc } from "@devdigest/shared";
import { shortenPath } from "@/lib/context-docs";
import { PATH_LABEL_MAX } from "../../constants";
import { fileName, filterDocs, groupByCategory } from "../../helpers";
import { s } from "./styles";

export function DocList({
  docs,
  selectedPath,
  onSelect,
}: {
  docs: ContextDoc[];
  selectedPath: string;
  onSelect: (path: string) => void;
}) {
  const t = useTranslations("context");
  const [filter, setFilter] = React.useState("");
  const groups = groupByCategory(filterDocs(docs, filter));
  return (
    <div style={s.wrap}>
      <div style={s.filterWrap}>
        <div style={s.filter}>
          <Icon.Search size={13} style={{ color: "var(--text-muted)" }} />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t("list.filterPlaceholder")}
            aria-label={t("list.filterPlaceholder")}
            style={s.filterInput}
          />
        </div>
      </div>
      <div style={s.scroll}>
        {groups.length === 0 ? (
          <div style={s.muted}>{t("list.noMatch")}</div>
        ) : (
          groups.map((g) => (
            <div key={g.category}>
              <div style={s.group}>
                {t(`category.${g.category}`)} · {g.docs.length}
              </div>
              {g.docs.map((d) => (
                <button
                  key={d.path}
                  type="button"
                  title={d.path}
                  aria-current={d.path === selectedPath ? "true" : undefined}
                  onClick={() => onSelect(d.path)}
                  style={s.row(d.path === selectedPath)}
                >
                  <span className="mono" style={s.name}>
                    {fileName(d.path)}
                  </span>
                  <span className="mono" style={s.path}>
                    {shortenPath(d.path, PATH_LABEL_MAX)}
                  </span>
                </button>
              ))}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
