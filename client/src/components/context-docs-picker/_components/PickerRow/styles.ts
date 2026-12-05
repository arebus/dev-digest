import type { CSSProperties } from "react";

export const s = {
  row: (attached: boolean, over: boolean, readOnly: boolean): CSSProperties => ({
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 12px",
    borderRadius: 8,
    border: "1px solid " + (over ? "var(--accent)" : "var(--border)"),
    background: attached || readOnly ? "var(--bg-elevated)" : "var(--bg-surface)",
  }),
  handle: (draggable: boolean): CSSProperties => ({
    display: "inline-grid",
    placeItems: "center",
    width: 18,
    color: "var(--text-muted)",
    cursor: draggable ? "grab" : "default",
    visibility: draggable ? "visible" : "hidden",
  }),
  grow: { flex: 1, minWidth: 0 } satisfies CSSProperties,
  name: { fontSize: 13.5, fontWeight: 600 } satisfies CSSProperties,
  folder: { fontSize: 12, color: "var(--text-muted)", whiteSpace: "nowrap" } satisfies CSSProperties,
  tokens: { fontSize: 12, color: "var(--text-muted)", whiteSpace: "nowrap", minWidth: 70, textAlign: "right" } satisfies CSSProperties,
  linkBtn: {
    fontSize: 12.5,
    color: "var(--accent)",
    background: "transparent",
    border: "none",
    cursor: "pointer",
    padding: "2px 6px",
  } satisfies CSSProperties,
} as const;
