/* PreviewModal — rendered markdown of one project document (read-only). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Markdown, Modal, Skeleton } from "@devdigest/ui";
import { useContextDocContent } from "@/lib/hooks/context-docs";

export function PreviewModal({ repoId, path, onClose }: { repoId: string; path: string; onClose: () => void }) {
  const t = useTranslations("context");
  const q = useContextDocContent(repoId, path);
  return (
    <Modal width={820} title={<span className="mono">{path}</span>} onClose={onClose}>
      <div style={{ padding: 20 }}>
        {q.isLoading ? (
          <Skeleton height={120} />
        ) : q.isError || !q.data ? (
          <div role="alert">{t("picker.previewError")}</div>
        ) : (
          <Markdown>{q.data.content}</Markdown>
        )}
      </div>
    </Modal>
  );
}
