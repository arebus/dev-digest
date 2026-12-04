import type { ContextDoc } from "@devdigest/shared";

export interface ContextCaps {
  maxDocTokens: number;
  maxRunTokens: number;
}

export interface PickerRowModel {
  path: string;
  /** null when the attached path is no longer in the repository's document list. */
  doc: ContextDoc | null;
  attached: boolean;
}

export type CapWarning =
  | { kind: "doc"; path: string; tokens: number; cap: number }
  | { kind: "run"; total: number; cap: number; position: number; skipped: string[] };

/** Last path segment. */
export function baseName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** Paths in order, each path once (first occurrence wins). */
export function dedupePaths(...lists: string[][]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of lists.flat()) {
    if (!seen.has(p)) {
      seen.add(p);
      out.push(p);
    }
  }
  return out;
}

/** Tokens a path adds: its document's count, or 0 when it is not in the list. */
export function tokensFor(docs: ContextDoc[], path: string): number {
  return docs.find((d) => d.path === path)?.tokens ?? 0;
}

/** Total tokens of own + inherited paths after removing duplicate paths; missing paths count 0. */
export function attachedTotal(docs: ContextDoc[], ownPaths: string[], inheritedPaths: string[] = []): number {
  const byPath = new Map(docs.map((d) => [d.path, d.tokens]));
  return dedupePaths(ownPaths, inheritedPaths).reduce((sum, p) => sum + (byPath.get(p) ?? 0), 0);
}

/**
 * Warnings against the effective caps. A document over the per-document cap is
 * cut; once the running total (each document at most the per-document cap)
 * would exceed the per-run cap, that document and every later one is skipped.
 */
export function capWarnings(docs: ContextDoc[], paths: string[], caps: ContextCaps): CapWarning[] {
  const byPath = new Map(docs.map((d) => [d.path, d.tokens]));
  const unique = dedupePaths(paths);
  const warnings: CapWarning[] = [];
  let running = 0;
  let total = 0;
  let skipFrom = -1;
  unique.forEach((path, i) => {
    const tokens = byPath.get(path) ?? 0;
    total += tokens;
    if (tokens > caps.maxDocTokens) warnings.push({ kind: "doc", path, tokens, cap: caps.maxDocTokens });
    if (skipFrom >= 0 || tokens === 0) return;
    const effective = Math.min(tokens, caps.maxDocTokens);
    if (running + effective > caps.maxRunTokens) skipFrom = i;
    else running += effective;
  });
  if (skipFrom >= 0) {
    warnings.push({ kind: "run", total, cap: caps.maxRunTokens, position: skipFrom + 1, skipped: unique.slice(skipFrom) });
  }
  return warnings;
}

/** The "Serializes as" preview: the heading followed by one line per attached path. */
export function serializesAs(paths: string[]): string {
  return ["## Project context", ...paths.map((p) => `- ${p}`)].join("\n");
}

/** Attached rows first (in attached order, including paths missing from the repo), then the rest by list order. */
export function buildRows(docs: ContextDoc[], attached: string[]): PickerRowModel[] {
  const byPath = new Map(docs.map((d) => [d.path, d]));
  const set = new Set(attached);
  const first = attached.map((path) => ({ path, doc: byPath.get(path) ?? null, attached: true }));
  const rest = docs.filter((d) => !set.has(d.path)).map((doc) => ({ path: doc.path, doc, attached: false }));
  return [...first, ...rest];
}

export function filterRows(rows: PickerRowModel[], q: string): PickerRowModel[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return rows;
  return rows.filter((r) => r.path.toLowerCase().includes(needle));
}

export function toggleAttached(paths: string[], path: string, on: boolean): string[] {
  if (on) return paths.includes(path) ? paths : [...paths, path];
  return paths.filter((p) => p !== path);
}

/** Drag-and-drop: put `dragPath` where `overPath` currently is. */
export function dropOn(paths: string[], dragPath: string, overPath: string): string[] {
  const from = paths.indexOf(dragPath);
  const to = paths.indexOf(overPath);
  if (from < 0 || to < 0 || from === to) return paths;
  const next = [...paths];
  next.splice(to, 0, next.splice(from, 1)[0]!);
  return next;
}
