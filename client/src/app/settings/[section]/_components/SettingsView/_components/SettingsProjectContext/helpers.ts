import { SettingsUpdate } from "@devdigest/shared";
import type { ContextDocsSettings } from "@/lib/context-docs";

export interface FormValues {
  globs: string[];
  maxDoc: string;
  maxRun: string;
}

export interface FormErrors {
  /** Error text per glob row index. */
  globs: Record<number, string>;
  /** Error for the list itself (empty / too many). */
  globList?: string;
  maxDoc?: string;
  maxRun?: string;
  /** True when any local rule failed. */
  any: boolean;
}

export function toFormValues(s: ContextDocsSettings): FormValues {
  return { globs: [...s.globs], maxDoc: String(s.maxDocTokens), maxRun: String(s.maxRunTokens) };
}

const INT = /^\d+$/;

/**
 * Local validation that mirrors the shared `SettingsUpdate` schema (so the
 * inline errors match what the server would answer with 422). `notInteger`
 * is the message for a cap that is not a whole number.
 */
export function validate(v: FormValues, notInteger: string): { patch: Partial<SettingsUpdate>; errors: FormErrors } {
  const errors: FormErrors = { globs: {}, any: false };
  if (!INT.test(v.maxDoc.trim())) errors.maxDoc = notInteger;
  if (!INT.test(v.maxRun.trim())) errors.maxRun = notInteger;
  const patch = {
    context_docs_globs: v.globs.map((g) => g.trim()),
    context_docs_max_doc_tokens: errors.maxDoc ? 0 : Number(v.maxDoc.trim()),
    context_docs_max_run_tokens: errors.maxRun ? 0 : Number(v.maxRun.trim()),
  };
  const parsed = SettingsUpdate.safeParse(patch);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const [key, idx] = issue.path;
      if (key === "context_docs_globs") {
        if (typeof idx === "number") errors.globs[idx] ??= issue.message;
        else errors.globList ??= issue.message;
      } else if (key === "context_docs_max_doc_tokens" && !errors.maxDoc) errors.maxDoc = issue.message;
      else if (key === "context_docs_max_run_tokens" && !errors.maxRun) errors.maxRun = issue.message;
    }
  }
  errors.any = Object.keys(errors.globs).length > 0 || !!errors.globList || !!errors.maxDoc || !!errors.maxRun;
  return { patch, errors };
}
