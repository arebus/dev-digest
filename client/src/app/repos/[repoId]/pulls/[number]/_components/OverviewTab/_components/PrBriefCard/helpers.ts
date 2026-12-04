/** Pure helpers for the PR brief card. */
import type { BriefMissingInput } from "@devdigest/shared";

/** Shorten a long path to at most `max` chars, keeping the tail (file name). */
export function shortenPath(path: string, max: number): string {
  if (max < 2 || path.length <= max) return path;
  return `…${path.slice(path.length - (max - 1))}`;
}

/** Whether `path` is one of the PR's changed files. */
export function isInDiff(path: string, currentFiles: string[]): boolean {
  return currentFiles.includes(path);
}

/** Message keys (under `brief.missing`) for one missing input. */
export function missingInputLabelKey(item: BriefMissingInput): {
  input: string;
  status: string;
} {
  return { input: `missing.input.${item.input}`, status: `missing.status.${item.status}` };
}
