/* ContextDocsPicker — the shared document list of the agent and skill Context
   tabs: tick / untick / reorder attached documents (the full ordered list goes
   out on every change), filter, per-row and total tokens, cap warnings. The
   parent owns persistence (`onChange`) and the optimistic cache. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import type { ContextDoc } from "@devdigest/shared";
import { PickerRow } from "./_components/PickerRow";
import { PreviewModal } from "./_components/PreviewModal";
import {
  attachedTotal,
  baseName,
  buildRows,
  capWarnings,
  dropOn,
  filterRows,
  toggleAttached,
  type CapWarning,
  type ContextCaps,
} from "./helpers";
import { s } from "./styles";

export interface InheritedDocs {
  skill_id: string;
  skill_name: string;
  paths: string[];
}

export interface ContextDocsPickerProps {
  repoId: string;
  docs: ContextDoc[];
  attached: string[];
  onChange: (paths: string[]) => void;
  caps: ContextCaps;
  /** Read-only documents inherited from linked, enabled skills (agent tab). */
  inherited?: InheritedDocs[];
  /** Title + badge slot rendered at the top of the header row. */
  header?: React.ReactNode;
  /** Badge text; defaults to "X of Y attached". */
  badge?: string;
  hint?: React.ReactNode;
  /** True when the last save failed and was rolled back. */
  saveFailed?: boolean;
  /** Extra footer content (e.g. the skill "Serializes as" box). */
  children?: React.ReactNode;
}

function Warning({ w }: { w: CapWarning }) {
  const t = useTranslations("context");
  const text =
    w.kind === "doc"
      ? t("picker.warning.doc", { path: w.path, tokens: w.tokens, cap: w.cap })
      : t("picker.warning.run", { total: w.total, cap: w.cap, position: w.position, paths: w.skipped.map(baseName).join(", ") });
  return (
    <div role="alert" data-testid={`cap-warning-${w.kind}`} style={s.warning}>
      {text}
    </div>
  );
}

export function ContextDocsPicker({
  repoId,
  docs,
  attached,
  onChange,
  caps,
  inherited = [],
  header,
  badge,
  hint,
  saveFailed,
  children,
}: ContextDocsPickerProps) {
  const t = useTranslations("context");
  const [filter, setFilter] = React.useState("");
  const [dragPath, setDragPath] = React.useState<string | null>(null);
  const [overPath, setOverPath] = React.useState<string | null>(null);
  const [previewPath, setPreviewPath] = React.useState<string | null>(null);

  const byPath = new Map(docs.map((d) => [d.path, d]));
  const inheritedPaths = inherited.flatMap((i) => i.paths);
  const rows = buildRows(docs, attached);
  const visible = filterRows(rows, filter);
  const total = attachedTotal(docs, attached, inheritedPaths);
  const warnings = capWarnings(docs, [...attached, ...inheritedPaths], caps);
  const attachedPresent = attached.filter((p) => byPath.has(p)).length;
  const endDrag = () => {
    setDragPath(null);
    setOverPath(null);
  };

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        {header}
        <Badge color="var(--accent)" bg="var(--accent-bg)">
          {badge ?? t("picker.attachedOf", { attached: attachedPresent, total: docs.length })}
        </Badge>
        <div style={s.spacer} />
        <div style={s.filter}>
          <Icon.Search size={13} style={{ color: "var(--text-muted)" }} />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t("picker.filterPlaceholder")}
            aria-label={t("picker.filterPlaceholder")}
            style={s.filterInput}
          />
        </div>
      </div>
      {hint && <p style={s.hint}>{hint}</p>}
      {saveFailed && (
        <div role="alert" style={s.error}>
          {t("picker.saveFailed")}
        </div>
      )}
      {warnings.map((w, i) => (
        <Warning key={`${w.kind}-${i}`} w={w} />
      ))}

      {docs.length === 0 && attached.length === 0 ? (
        <div style={s.muted}>{t("picker.noDocs")}</div>
      ) : visible.length === 0 ? (
        <div style={s.muted}>{t("picker.noMatch")}</div>
      ) : (
        <div style={s.list}>
          {visible.map((row) => (
            <PickerRow
              key={row.path}
              row={row}
              dragOver={!!dragPath && overPath === row.path && dragPath !== row.path}
              onToggle={(on) => onChange(toggleAttached(attached, row.path, on))}
              onDetach={() => onChange(toggleAttached(attached, row.path, false))}
              onPreview={() => setPreviewPath(row.path)}
              onDragStart={() => setDragPath(row.path)}
              onDragOver={() => row.attached && dragPath && setOverPath(row.path)}
              onDrop={() => {
                if (dragPath && row.attached) onChange(dropOn(attached, dragPath, row.path));
                endDrag();
              }}
              onDragEnd={endDrag}
            />
          ))}
        </div>
      )}

      {inherited.some((i) => i.paths.length > 0) && (
        <>
          <h3 style={s.inheritedHeading}>{t("picker.inheritedHeading")}</h3>
          <div style={s.list}>
            {inherited.flatMap((i) =>
              i.paths.map((path) => (
                <PickerRow
                  key={`${i.skill_id}:${path}`}
                  row={{ path, doc: byPath.get(path) ?? null, attached: true }}
                  readOnly
                  source={i.skill_name}
                  onPreview={() => setPreviewPath(path)}
                />
              )),
            )}
          </div>
        </>
      )}

      <div style={s.footer}>
        <span style={s.total}>{t("picker.total", { count: total })}</span>
        <div style={s.spacer} />
        <span>{t("picker.injectedNote")}</span>
      </div>
      {children}
      {previewPath && <PreviewModal repoId={repoId} path={previewPath} onClose={() => setPreviewPath(null)} />}
    </div>
  );
}
