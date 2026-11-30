import type { CSSProperties } from "react";
import { GRAPH_LAYOUT } from "../../constants";

export const s = {
  root: { display: "flex", flexDirection: "column", gap: 12, minWidth: 0 } satisfies CSSProperties,
  scroll: { overflowX: "auto" } satisfies CSSProperties,
  // Scales down with the card to `minWidth`, never up past its natural size.
  svg: {
    display: "block",
    width: "100%",
    minWidth: GRAPH_LAYOUT.minWidth,
    maxWidth: GRAPH_LAYOUT.width,
    margin: "0 auto",
  } satisfies CSSProperties,
  edge: { fill: "none", stroke: "var(--border)", strokeWidth: 1.5 } satisfies CSSProperties,
  label: { fontSize: 12, fill: "var(--text-primary)" } satisfies CSSProperties,
  legend: {
    display: "flex",
    flexWrap: "wrap",
    gap: 16,
    margin: 0,
    padding: 0,
    listStyle: "none",
    fontSize: 12,
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  legendItem: { display: "flex", alignItems: "center", gap: 6 } satisfies CSSProperties,
  empty: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;

export function nodeFor(stroke: string): CSSProperties {
  return { fill: "var(--bg-surface)", stroke };
}

export function dotFor(background: string): CSSProperties {
  return { width: 8, height: 8, borderRadius: "50%", background };
}
