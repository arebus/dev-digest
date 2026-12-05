import type { CSSProperties } from "react";

export const s = {
  title: { fontSize: 16, fontWeight: 700 } satisfies CSSProperties,
  box: {
    marginTop: 14,
    padding: 12,
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
  } satisfies CSSProperties,
  boxLabel: {
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: "var(--text-muted)",
    marginBottom: 6,
  } satisfies CSSProperties,
  pre: { margin: 0, fontSize: 12.5, whiteSpace: "pre-wrap", wordBreak: "break-all" } satisfies CSSProperties,
} as const;
