/* PickerRow — one document in a Context tab: drag handle, checkbox, name,
   folder, category tag, per-document tokens and Preview. A path that is no
   longer in the repository gets a "Not found in repo" badge and Detach. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Checkbox, Icon } from "@devdigest/ui";
import { CATEGORY_COLORS } from "@/lib/context-docs";
import { baseName, type PickerRowModel } from "../../helpers";
import { s } from "./styles";

export interface PickerRowProps {
  row: PickerRowModel;
  /** Read-only rows (inherited from skills) have no checkbox, handle or detach. */
  readOnly?: boolean;
  /** Skill name shown as a marker on inherited rows. */
  source?: string;
  dragOver?: boolean;
  onToggle?: (on: boolean) => void;
  onDetach?: () => void;
  onPreview?: () => void;
  onDragStart?: () => void;
  onDragOver?: () => void;
  onDrop?: () => void;
  onDragEnd?: () => void;
}

export function PickerRow({
  row,
  readOnly,
  source,
  dragOver,
  onToggle,
  onDetach,
  onPreview,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: PickerRowProps) {
  const t = useTranslations("context");
  const { path, doc, attached } = row;
  const name = baseName(path);
  const draggable = attached && !readOnly && doc !== null;
  const cat = doc ? CATEGORY_COLORS[doc.category] : null;
  return (
    <div
      data-testid={`doc-row-${path}`}
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer?.setData("text/plain", path);
        onDragStart?.();
      }}
      onDragOver={(e) => {
        e.preventDefault();
        onDragOver?.();
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDrop?.();
      }}
      onDragEnd={onDragEnd}
      style={s.row(attached, !!dragOver, !!readOnly)}
    >
      {!readOnly && (
        <span style={s.handle(draggable)} title={t("picker.dragHandle", { name })} aria-hidden="true">
          <Icon.Menu size={14} />
        </span>
      )}
      <div style={s.grow} title={path}>
        {readOnly ? (
          <span className="mono" style={s.name}>
            {name}
          </span>
        ) : (
          <Checkbox
            checked={attached}
            onChange={onToggle}
            label={
              <span className="mono" style={s.name}>
                {name}
              </span>
            }
          />
        )}
      </div>
      {doc && <span style={s.folder}>{doc.folder}</span>}
      {doc && cat && (
        <Badge color={cat.color} bg={cat.bg}>
          {t(`category.${doc.category}`)}
        </Badge>
      )}
      {source && <Badge color="var(--text-muted)">{t("picker.inheritedFrom", { name: source })}</Badge>}
      {!doc && <Badge color="var(--crit)" bg="var(--crit-bg)">{t("picker.notFound")}</Badge>}
      <span className="mono" style={s.tokens}>
        {t("picker.rowTokens", { count: doc?.tokens ?? 0 })}
      </span>
      {doc ? (
        <button type="button" style={s.linkBtn} aria-label={t("picker.previewLabel", { name })} onClick={onPreview}>
          {t("picker.preview")}
        </button>
      ) : (
        !readOnly && (
          <button type="button" style={s.linkBtn} aria-label={t("picker.detachLabel", { name })} onClick={onDetach}>
            {t("picker.detach")}
          </button>
        )
      )}
    </div>
  );
}
