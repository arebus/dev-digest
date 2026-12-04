import type { CSSProperties } from "react";

export const s = {
  wrap: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column" } satisfies CSSProperties,
  head: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "14px 24px",
    borderBottom: "1px solid var(--border)",
  } satisfies CSSProperties,
  name: { fontSize: 15, fontWeight: 700, wordBreak: "break-all" } satisfies CSSProperties,
  meta: { fontSize: 12.5, color: "var(--text-muted)", whiteSpace: "nowrap" } satisfies CSSProperties,
  body: { flex: 1, overflow: "auto", padding: "20px 24px", fontSize: 14 } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
