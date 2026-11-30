/** Order of the stat row; each key has a `blast.stat.*` label. */
export const STAT_KEYS = ["symbols", "callers", "endpoints", "crons"] as const;

/** Chip look per impact kind: endpoints are blue, cron jobs amber. */
export const IMPACT_CHIPS = {
  endpoints: { color: "var(--accent)", bg: "var(--accent-bg)", icon: "Globe" },
  crons: { color: "var(--warn)", bg: "var(--warn-bg)", icon: "Clock" },
} as const;
