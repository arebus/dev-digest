/* ContextFooter — "Indexed: N files · T tokens total · last X ago" and the
   clone refresh action (resync, then reload the list). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { ContextDocList } from "@devdigest/shared";
import { relativeAgo } from "@/lib/context-docs";
import { footerStats } from "../../helpers";
import { s } from "./styles";

export function ContextFooter({
  list,
  refreshing,
  error,
  onRefresh,
}: {
  list: ContextDocList;
  refreshing: boolean;
  error: string | null;
  onRefresh: () => void;
}) {
  const t = useTranslations("context");
  const { files, tokens } = footerStats(list);
  const ago = relativeAgo(list.synced_at);
  const agoText = ago ? t(`ago.${ago.key}`, { count: ago.count }) : null;
  return (
    <div style={s.wrap}>
      <span style={s.dot} aria-hidden="true" />
      <span>
        {agoText
          ? t("footer.indexedAgo", { files, tokens, ago: agoText })
          : t("footer.indexed", { files, tokens })}
      </span>
      <span style={{ flex: 1 }} />
      {error && (
        <span role="alert" style={s.error}>
          {t("footer.refreshFailed", { message: error })}
        </span>
      )}
      <Button kind="secondary" size="sm" icon="RefreshCw" loading={refreshing} onClick={onRefresh}>
        {refreshing ? t("footer.refreshing") : t("footer.refresh")}
      </Button>
    </div>
  );
}
