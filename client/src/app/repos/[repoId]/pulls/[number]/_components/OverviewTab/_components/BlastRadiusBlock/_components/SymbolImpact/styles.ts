import type { CSSProperties } from "react";

export const s = {
  item: {
    borderTop: "1px solid var(--border)",
    padding: "10px 0",
    display: "flex",
    flexDirection: "column",
    gap: 8,
  } satisfies CSSProperties,
  toggle: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: 0,
    border: "none",
    background: "transparent",
    color: "var(--text-primary)",
    textAlign: "left",
    cursor: "pointer",
  } satisfies CSSProperties,
  symbol: { fontSize: 13.5, fontWeight: 600, overflowWrap: "anywhere" } satisfies CSSProperties,
  count: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  callers: {
    margin: 0,
    padding: "0 0 0 22px",
    listStyle: "none",
    fontSize: 13,
    lineHeight: 1.7,
    color: "var(--text-secondary)",
    overflowWrap: "anywhere",
  } satisfies CSSProperties,
  callerName: { marginRight: 8 } satisfies CSSProperties,
  link: { color: "var(--accent-text)" } satisfies CSSProperties,
  chips: {
    display: "flex",
    flexWrap: "wrap",
    gap: 6,
    margin: 0,
    padding: "0 0 0 22px",
    listStyle: "none",
  } satisfies CSSProperties,
  chip: { whiteSpace: "normal", overflowWrap: "anywhere" } satisfies CSSProperties,
} as const;
