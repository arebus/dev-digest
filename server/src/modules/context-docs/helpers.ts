/**
 * Pure rules of Project Context: glob matching, categories, the injected body,
 * token accounting and the injection plan. No I/O, no Container, no db.
 */
import picomatch from 'picomatch';
import {
  CONTEXT_DOCS_DEFAULT_GLOBS,
  CONTEXT_DOCS_DEFAULT_MAX_DOC_TOKENS,
  CONTEXT_DOCS_DEFAULT_MAX_RUN_TOKENS,
  ContextDocsGlobs,
  SettingsKnown,
  type ContextDocCategory,
  type ProjectContextTrace,
  type ProjectContextTraceDoc,
} from '@devdigest/shared';
import { wrapUntrusted } from '../../platform/prompt.js';
import { DOC_CATEGORIES, PATH_LINE_PREFIX, TRUNCATED_MARKER } from './constants.js';
import type { ContextDocsSettings, PlannedDoc, RunDocRef } from './types.js';

export type CountFn = (text: string) => number;

/** Effective settings from stored rows; each key falls back to its default on a missing or invalid value. */
export function resolveContextDocsSettings(rows: { key: string; value: unknown }[]): ContextDocsSettings {
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  const globs = ContextDocsGlobs.safeParse(byKey.get('context_docs_globs'));
  const doc = SettingsKnown.shape.context_docs_max_doc_tokens.safeParse(byKey.get('context_docs_max_doc_tokens'));
  const run = SettingsKnown.shape.context_docs_max_run_tokens.safeParse(byKey.get('context_docs_max_run_tokens'));
  let maxDocTokens = doc.success ? doc.data : CONTEXT_DOCS_DEFAULT_MAX_DOC_TOKENS;
  let maxRunTokens = run.success ? run.data : CONTEXT_DOCS_DEFAULT_MAX_RUN_TOKENS;
  if (maxDocTokens > maxRunTokens) {
    maxDocTokens = CONTEXT_DOCS_DEFAULT_MAX_DOC_TOKENS;
    maxRunTokens = CONTEXT_DOCS_DEFAULT_MAX_RUN_TOKENS;
  }
  return {
    globs: globs.success ? globs.data : [...CONTEXT_DOCS_DEFAULT_GLOBS],
    maxDocTokens,
    maxRunTokens,
  };
}

/** Accepts a repository-relative posix path that ends with `.md` and matches at least one glob. */
export function makeGlobMatcher(globs: readonly string[]): (path: string) => boolean {
  const isMatch = picomatch([...globs], { dot: false, nonegate: true, noext: true });
  return (path) => path.endsWith('.md') && isMatch(path);
}

/** The deepest folder segment named specs/docs/insights; the file name never counts. */
export function categoryOf(path: string): ContextDocCategory {
  const segments = path.split('/').slice(0, -1);
  for (let i = segments.length - 1; i >= 0; i--) {
    const s = segments[i] as ContextDocCategory;
    if ((DOC_CATEGORIES as readonly string[]).includes(s)) return s;
  }
  // Unreachable for the default glob; a custom glob may match elsewhere.
  return 'docs';
}

export function folderOf(path: string): string {
  const i = path.lastIndexOf('/');
  return i < 0 ? '' : path.slice(0, i + 1);
}

export function isBlankText(text: string): boolean {
  return text.trim().length === 0;
}

/** The single source of the text injected for a document. */
export function docBody(path: string, text: string): string {
  return `${PATH_LINE_PREFIX}${path}\n\n${text}`;
}

/** Tokens of the block as the prompt sends it (delimiters included). 0 for a blank body. */
export function countDocTokens(body: string, label: string, count: CountFn): number {
  if (isBlankText(body)) return 0;
  return count(wrapUntrusted(label, body));
}

/**
 * Largest prefix of `text` whose wrapped body (path line + `[truncated]`
 * marker) fits `maxTokens`. Binary search on `count` only.
 */
export function truncateToTokens(
  path: string,
  text: string,
  maxTokens: number,
  label: string,
  count: CountFn,
): { body: string; tokens: number } {
  const build = (len: number) => {
    let end = len;
    const prev = text.charCodeAt(end - 1);
    if (end > 0 && prev >= 0xd800 && prev <= 0xdbff) end -= 1; // never split a surrogate pair
    return docBody(path, `${text.slice(0, end)}\n${TRUNCATED_MARKER}`);
  };
  const tokensOf = (body: string) => count(wrapUntrusted(label, body));
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (tokensOf(build(mid)) <= maxTokens) lo = mid;
    else hi = mid - 1;
  }
  const body = build(lo);
  return { body, tokens: tokensOf(body) };
}

/** Agent's own paths, then each skill's paths in the given order; first occurrence of a path wins. */
export function orderRunDocs(
  own: string[],
  skills: { name: string; paths: string[] }[],
  agentName: string,
): RunDocRef[] {
  const seen = new Set<string>();
  const out: RunDocRef[] = [];
  const add = (path: string, source: RunDocRef['source']) => {
    if (seen.has(path)) return;
    seen.add(path);
    out.push({ path, source });
  };
  for (const p of own) add(p, { kind: 'agent', name: agentName });
  for (const s of skills) for (const p of s.paths) add(p, { kind: 'skill', name: s.name });
  return out;
}

/** Decide, per document in order, what is sent: bodies (without delimiters) and the trace rows. */
export function planInjection(
  docs: PlannedDoc[],
  caps: { maxDocTokens: number; maxRunTokens: number },
  count: CountFn,
): { bodies: string[]; trace: Omit<ProjectContextTrace, 'clone_sha'> } {
  const bodies: string[] = [];
  const rows: ProjectContextTraceDoc[] = [];
  let total = 0;
  let budgetHit = false;
  const row = (d: PlannedDoc, tokens: number, status: ProjectContextTraceDoc['status']) =>
    rows.push({ path: d.path, source: d.source, tokens, status });

  for (const d of docs) {
    if (budgetHit) {
      row(d, 0, 'skipped_budget');
      continue;
    }
    if (d.text === null) {
      row(d, 0, 'missing');
      continue;
    }
    if (isBlankText(d.text)) {
      row(d, 0, 'empty');
      continue;
    }
    const label = `spec-${bodies.length}`;
    let body = docBody(d.path, d.text);
    let tokens = countDocTokens(body, label, count);
    let status: ProjectContextTraceDoc['status'] = 'injected';
    if (tokens > caps.maxDocTokens) {
      ({ body, tokens } = truncateToTokens(d.path, d.text, caps.maxDocTokens, label, count));
      status = 'truncated';
    }
    if (total + tokens > caps.maxRunTokens) {
      budgetHit = true;
      row(d, 0, 'skipped_budget');
      continue;
    }
    total += tokens;
    bodies.push(body);
    row(d, tokens, status);
  }
  return { bodies, trace: { tokens: total, docs: rows } };
}

export function projectContextLogLine(injected: number, tokens: number, skipped: number): string {
  return `project context: ${injected} doc(s), ${tokens} tokens; ${skipped} skipped (missing/budget)`;
}
