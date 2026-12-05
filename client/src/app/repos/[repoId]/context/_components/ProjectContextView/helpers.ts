import type { ContextDoc, ContextDocList } from "@devdigest/shared";
import { CATEGORY_ORDER } from "@/lib/context-docs";

export interface DocGroup {
  category: ContextDoc["category"];
  docs: ContextDoc[];
}

/** Documents grouped by category in the fixed specs → docs → insights order; empty groups dropped. */
export function groupByCategory(docs: ContextDoc[]): DocGroup[] {
  return CATEGORY_ORDER.map((category) => ({ category, docs: docs.filter((d) => d.category === category) })).filter(
    (g) => g.docs.length > 0,
  );
}

/** Case-insensitive match on the path (which includes the file name). */
export function filterDocs(docs: ContextDoc[], q: string): ContextDoc[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return docs;
  return docs.filter((d) => d.path.toLowerCase().includes(needle));
}

/** Numbers for the "Indexed: N files · T tokens total" footer. */
export function footerStats(list: Pick<ContextDocList, "docs" | "total_tokens">): { files: number; tokens: number } {
  return { files: list.docs.length, tokens: list.total_tokens };
}

export function fileName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}
