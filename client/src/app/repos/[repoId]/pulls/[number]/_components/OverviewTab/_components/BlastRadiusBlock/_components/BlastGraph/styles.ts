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

const FADE = "opacity 120ms, stroke 120ms";

/** `active` is undefined while nothing is hovered. */
export function edgeFor(active: boolean | undefined): CSSProperties {
  return {
    fill: "none",
    stroke: active ? "var(--accent)" : "var(--border-strong)",
    strokeWidth: active ? 2.5 : 1.5,
    opacity: active === false ? 0.2 : 1,
    transition: FADE,
  };
}

export function groupFor(active: boolean | undefined): CSSProperties {
  return { opacity: active === false ? 0.35 : 1, transition: FADE };
}

export function nodeFor(stroke: string): CSSProperties {
  return { fill: "var(--bg-surface)", stroke };
}

export function dotFor(background: string): CSSProperties {
  return { width: 8, height: 8, borderRadius: "50%", background };
}
