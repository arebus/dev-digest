/* lib/context-docs.ts — cross-feature pure helpers for Project Context
   (used by the Project Context page, the agent/skill Context tabs and Settings). */
import {
  CONTEXT_DOCS_DEFAULT_GLOBS,
  CONTEXT_DOCS_DEFAULT_MAX_DOC_TOKENS,
  CONTEXT_DOCS_DEFAULT_MAX_RUN_TOKENS,
  type ContextDocCategory,
  type Settings,
} from "@devdigest/shared";

export const CATEGORY_COLORS: Record<ContextDocCategory, { color: string; bg: string }> = {
  specs: { color: "var(--info, #4c8dff)", bg: "var(--info-bg, rgba(76,141,255,0.14))" },
  docs: { color: "var(--ok)", bg: "var(--ok-bg)" },
  insights: { color: "var(--warn, #d9a441)", bg: "var(--warn-bg, rgba(217,164,65,0.14))" },
};

export const CATEGORY_ORDER: readonly ContextDocCategory[] = ["specs", "docs", "insights"];

export interface ContextDocsSettings {
  globs: string[];
  maxDocTokens: number;
  maxRunTokens: number;
}

export const CONTEXT_DOCS_DEFAULTS: ContextDocsSettings = {
  globs: [...CONTEXT_DOCS_DEFAULT_GLOBS],
  maxDocTokens: CONTEXT_DOCS_DEFAULT_MAX_DOC_TOKENS,
  maxRunTokens: CONTEXT_DOCS_DEFAULT_MAX_RUN_TOKENS,
};

/** The three effective Project Context values; defaults for anything unset/invalid. */
export function settingsWithContextDefaults(settings: Settings | undefined | null): ContextDocsSettings {
  const g = settings?.context_docs_globs;
  const d = settings?.context_docs_max_doc_tokens;
  const r = settings?.context_docs_max_run_tokens;
  return {
    globs: Array.isArray(g) && g.length > 0 ? [...g] : [...CONTEXT_DOCS_DEFAULTS.globs],
    maxDocTokens: typeof d === "number" ? d : CONTEXT_DOCS_DEFAULTS.maxDocTokens,
    maxRunTokens: typeof r === "number" ? r : CONTEXT_DOCS_DEFAULTS.maxRunTokens,
  };
}

/** Shorten a long path in the middle, keeping the file name: "a/…/b/file.md". */
export function shortenPath(path: string, max: number): string {
  if (path.length <= max) return path;
  const parts = path.split("/");
  const file = parts[parts.length - 1]!;
  if (parts.length === 1 || file.length + 2 >= max) return `…${path.slice(path.length - (max - 1))}`;
  const head = parts[0]!;
  const candidate = `${head}/…/${file}`;
  if (candidate.length <= max) {
    // grow the tail with parent folders while it still fits
    let tail = file;
    for (let i = parts.length - 2; i > 0; i--) {
      const next = `${parts[i]}/${tail}`;
      if (`${head}/…/${next}`.length > max) break;
      tail = next;
    }
    return `${head}/…/${tail}`;
  }
  return `…/${file}`;
}

export interface AgoParts {
  key: "justNow" | "minutes" | "hours" | "days";
  count: number;
}

/** Elapsed time since an ISO timestamp as i18n-ready parts; null for no/invalid input. */
export function relativeAgo(iso: string | null | undefined, now: number = Date.now()): AgoParts | null {
  if (!iso) return null;
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return null;
  const m = Math.max(0, Math.floor((now - then) / 60_000));
  if (m < 1) return { key: "justNow", count: 0 };
  if (m < 60) return { key: "minutes", count: m };
  const h = Math.floor(m / 60);
  if (h < 24) return { key: "hours", count: h };
  return { key: "days", count: Math.floor(h / 24) };
}
