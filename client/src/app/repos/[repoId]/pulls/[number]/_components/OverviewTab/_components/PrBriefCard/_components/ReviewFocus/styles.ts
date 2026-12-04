import type { CSSProperties } from "react";

export const s = {
  head: { display: "flex", alignItems: "center", gap: 8, margin: "0 0 8px" } satisfies CSSProperties,
  title: {
    margin: 0,
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: "0.07em",
    textTransform: "uppercase",
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  list: { margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 6 } satisfies CSSProperties,
  item: {
    display: "flex",
    gap: 8,
    alignItems: "baseline",
    flexWrap: "wrap",
    fontSize: 13.5,
    color: "var(--text-secondary)",
    overflowWrap: "anywhere",
  } satisfies CSSProperties,
  link: {
    background: "none",
    border: "none",
    padding: 0,
    cursor: "pointer",
    color: "var(--accent-text)",
    fontSize: 13,
    textAlign: "left",
    overflowWrap: "anywhere",
  } satisfies CSSProperties,
  plain: { fontSize: 13, color: "var(--text-muted)", overflowWrap: "anywhere" } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
