import type { BlastView } from "./types";

export const VIEW_OPTIONS = [
  { value: "tree", labelKey: "view.tree" },
  { value: "graph", labelKey: "view.graph" },
] as const satisfies readonly { value: BlastView; labelKey: string }[];
