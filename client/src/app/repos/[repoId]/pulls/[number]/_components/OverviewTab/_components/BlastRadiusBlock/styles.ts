import type { CSSProperties } from "react";

export const s = {
  box: {
    border: "1px solid var(--border)",
    borderRadius: 8,
    background: "var(--bg-elevated)",
    padding: 18,
    display: "flex",
    flexDirection: "column",
    gap: 16,
  } satisfies CSSProperties,
  headerRight: { display: "flex", alignItems: "center", gap: 8 } satisfies CSSProperties,
  statRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 16,
  } satisfies CSSProperties,
  stats: {
    display: "flex",
    flexWrap: "wrap",
    gap: 28,
    margin: 0,
  } satisfies CSSProperties,
  // Value above label, while the DOM keeps the <dt>/<dd> order.
  stat: { display: "flex", flexDirection: "column-reverse" } satisfies CSSProperties,
  statValue: {
    margin: 0,
    fontSize: 22,
    fontWeight: 700,
    color: "var(--text-primary)",
  } satisfies CSSProperties,
  statLabel: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  error: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 12,
  } satisfies CSSProperties,
  symbols: { margin: 0, padding: 0, listStyle: "none" } satisfies CSSProperties,
} as const;
