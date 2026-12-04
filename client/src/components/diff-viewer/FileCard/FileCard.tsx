/* FileCard — one collapsible file in the diff: header (path, +/- stat, comment
   count, findings dot) and, when open, its parsed lines plus any outdated
   comments and findings that point outside the diff. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, SEV } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import type { PrFile } from "@/lib/types";
import { AUTO_EXPAND_MAX_LINES } from "../constants";
import { findRenderedNewLine, parsePatch, type Line } from "../helpers";
import {
  buildThreads,
  keysForLine,
  partitionThreads,
  type CommentThread,
  type DiffCommentApi,
  cs,
} from "../comments";
import {
  openFindings,
  partitionFindings,
  worstSeverity,
  type DiffFindingApi,
} from "../findings";
import { s, chevronFor, findingDotFor } from "../styles";
import { CodeLine } from "../CodeLine";
import { OutdatedComments } from "../OutdatedComments";
import { disclosureProps } from "@/lib/a11y";

/** Threads anchored to a given parsed line (RIGHT=new, LEFT=old). */
function threadsForLine(ln: Line, matched: Map<string, CommentThread[]>): CommentThread[] {
  if (matched.size === 0) return [];
  const out: CommentThread[] = [];
  for (const key of keysForLine(ln)) {
    const list = matched.get(key);
    if (list) out.push(...list);
  }
  return out;
}

/** Findings anchored to a given parsed line (new-file side only). */
function findingsForLine(ln: Line, matched: Map<string, FindingRecord[]>): FindingRecord[] {
  return keysForLine(ln).flatMap((key) => matched.get(key) ?? []);
}

export function FileCard({
  file,
  commenting,
  findings,
  focused,
}: {
  file: PrFile;
  commenting?: DiffCommentApi;
  findings?: DiffFindingApi;
  /** Set when a deep link points at this file: opens it, highlights it, scrolls to it. */
  focused?: { line: number | null };
}) {
  const t = useTranslations("shell");
  const [open, setOpen] = React.useState(
    !!focused || (file.additions ?? 0) + (file.deletions ?? 0) <= AUTO_EXPAND_MAX_LINES
  );
  const cardRef = React.useRef<HTMLDivElement | null>(null);
  const lines = React.useMemo(() => parsePatch(file.patch), [file.patch]);
  const focusLine = focused ? focused.line : undefined;
  const isFocused = !!focused;

  // After mount (or when the target changes): open, then scroll to the target
  // line if it is rendered, else to the top of the card.
  React.useEffect(() => {
    if (!isFocused) return;
    setOpen(true);
    const root = cardRef.current;
    if (!root) return;
    const target =
      focusLine != null && findRenderedNewLine(lines, focusLine) >= 0
        ? root.querySelector<HTMLElement>(`[data-new-line="${focusLine}"]`)
        : null;
    (target ?? root).scrollIntoView?.({ block: "center" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFocused, focusLine]);
  const renderedKeys = React.useMemo(() => new Set(lines.flatMap(keysForLine)), [lines]);

  // Group this file's comments into threads, then split into ones we can anchor
  // to a rendered line vs. "outdated" (GitHub dropped the line / it's not here).
  const comments = commenting?.comments;
  const { matched, outdated } = React.useMemo(() => {
    if (!comments) return { matched: new Map<string, CommentThread[]>(), outdated: [] };
    const fileThreads = buildThreads(comments.filter((c) => c.path === file.path));
    return partitionThreads(fileThreads, renderedKeys);
  }, [comments, file.path, renderedKeys]);

  const fileFindings = findings?.byFile.get(file.path);
  const { matched: matchedFindings, outside } = React.useMemo(
    () => partitionFindings(fileFindings ?? [], renderedKeys),
    [fileFindings, renderedKeys],
  );
  const openList = openFindings(fileFindings ?? []);
  const worst = worstSeverity(openList);
  const FindingSlot = findings?.FindingSlot;

  const commentCount = commenting
    ? commenting.comments.filter((c) => c.path === file.path).length
    : 0;

  return (
    <div ref={cardRef} style={isFocused ? { ...s.fileCard, ...s.fileCardFocused } : s.fileCard}>
      <div {...disclosureProps(open, () => setOpen((o) => !o))} style={s.fileHeader}>
        <Icon.ChevronRight size={13} style={chevronFor(open)} />
        <Icon.FileText size={14} style={s.fileIcon} />
        <span className="mono" style={s.filePath}>
          {file.path}
        </span>
        {worst && (
          <span
            role="img"
            aria-label={t("diffViewer.fileHasFindings", { count: openList.length })}
            style={findingDotFor(SEV[worst].c)}
          />
        )}
        <span className="mono tnum" style={s.fileStat}>
          <span style={s.addText}>+{file.additions}</span>{" "}
          <span style={s.delText}>−{file.deletions}</span>
        </span>
        {commentCount > 0 && (
          <span
            style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--text-muted)" }}
          >
            <Icon.MessageSquare size={12} />
            {commentCount}
          </span>
        )}
      </div>
      {open && (
        <div style={s.fileBody}>
          {lines.length === 0 ? (
            <div style={s.noDiff}>{t("diffViewer.noDiffText")}</div>
          ) : (
            lines.map((ln, i) => (
              <CodeLine
                key={i}
                ln={ln}
                path={file.path}
                threads={threadsForLine(ln, matched)}
                commenting={commenting}
                findings={findingsForLine(ln, matchedFindings)}
                FindingSlot={FindingSlot}
              />
            ))
          )}
          {commenting && commenting.showComments && <OutdatedComments threads={outdated} />}
          {FindingSlot && outside.length > 0 && (
            <div style={cs.outdatedWrap}>
              <span style={cs.outdatedTitle}>
                {t("diffViewer.findingsOutsideDiff", { count: outside.length })}
              </span>
              {outside.map((f) => (
                <FindingSlot key={f.id} finding={f} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
