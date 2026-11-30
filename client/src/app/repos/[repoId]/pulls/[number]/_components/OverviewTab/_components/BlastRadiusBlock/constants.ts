/**
 * Graph layout in viewBox units. Label limits fit the node widths at 12px mono
 * (about 7.2 units per character).
 */
export const GRAPH_LAYOUT = {
  width: 900,
  /** Below this the graph scrolls sideways instead of shrinking further. */
  minWidth: 720,
  rowGap: 44,
  nodeHeight: 28,
  columns: {
    symbol: { x: 8, width: 180, maxChars: 22 },
    caller: { x: 352, width: 180, maxChars: 22 },
    target: { x: 652, width: 240, maxChars: 30 },
  },
} as const;

/** Node border (and legend dot) per kind, in legend order. */
export const GRAPH_COLORS = {
  symbol: "var(--accent)",
  caller: "var(--border-strong)",
  endpoint: "var(--accent)",
  cron: "var(--warn)",
} as const;

export const GRAPH_KINDS = ["symbol", "caller", "endpoint", "cron"] as const;

/** Order of the stat row; each key has a `blast.stat.*` label and an icon. */
export const STAT_KEYS = ["symbols", "callers", "endpoints", "crons"] as const;

export const STAT_ICONS = {
  symbols: "Code",
  callers: "CornerDownRight",
  endpoints: "Globe",
  crons: "Clock",
} as const;

/** Chip look per impact kind: endpoints are blue, cron jobs amber. */
export const IMPACT_CHIPS = {
  endpoints: { color: "var(--accent)", bg: "var(--accent-bg)", icon: "Globe" },
  crons: { color: "var(--warn)", bg: "var(--warn-bg)", icon: "Clock" },
} as const;
