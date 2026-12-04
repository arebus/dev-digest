/* DocPreview — rendered markdown of the selected document (read-only), with
   its token count and the number of agents that would receive it. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Markdown, Skeleton } from "@devdigest/ui";
import type { ContextDoc } from "@devdigest/shared";
import { useContextDocContent } from "@/lib/hooks/context-docs";
import { fileName } from "../../helpers";
import { s } from "./styles";

export function DocPreview({ repoId, doc }: { repoId: string; doc: ContextDoc }) {
  const t = useTranslations("context");
  const q = useContextDocContent(repoId, doc.path);
  return (
    <div style={s.wrap}>
      <div style={s.head}>
        <span className="mono" style={s.name} title={doc.path}>
          {fileName(doc.path)}
        </span>
        <span style={{ flex: 1 }} />
        <span className="mono" style={s.meta}>
          {t("preview.tokens", { count: doc.tokens })}
        </span>
        <span style={s.meta}>{t("preview.usedBy", { count: doc.used_by_agents })}</span>
      </div>
      <div style={s.body}>
        {q.isLoading ? (
          <Skeleton height={120} />
        ) : q.isError || !q.data ? (
          <div role="alert" style={s.muted}>
            {t("preview.loadError")}
          </div>
        ) : (
          <Markdown>{q.data.content}</Markdown>
        )}
      </div>
    </div>
  );
}
