import type { CSSProperties } from "react";

export const s = {
  title: {
    margin: "0 0 8px",
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: "0.07em",
    textTransform: "uppercase",
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  list: { margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 4 } satisfies CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "8px 6px",
    cursor: "pointer",
    borderRadius: 6,
  } satisfies CSSProperties,
  rowTitle: { fontSize: 13.5, fontWeight: 500, color: "var(--text-primary)", overflowWrap: "anywhere" } satisfies CSSProperties,
  path: { fontSize: 12, color: "var(--text-muted)", overflowWrap: "anywhere" } satisfies CSSProperties,
  files: { margin: "0 0 4px 32px", display: "flex", flexWrap: "wrap", gap: 10 } satisfies CSSProperties,
  link: {
    background: "none",
    border: "none",
    padding: 0,
    cursor: "pointer",
    color: "var(--accent-text)",
    fontSize: 12,
    textAlign: "left",
    overflowWrap: "anywhere",
  } satisfies CSSProperties,
  grow: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 } satisfies CSSProperties,
  explanation: {
    margin: "0 0 8px 32px",
    fontSize: 13,
    lineHeight: 1.55,
    color: "var(--text-secondary)",
    overflowWrap: "anywhere",
  } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
