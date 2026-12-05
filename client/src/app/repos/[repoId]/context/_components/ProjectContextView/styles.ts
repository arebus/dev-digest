import type { CSSProperties } from "react";

export const s = {
  page: { display: "flex", flexDirection: "column", height: "calc(100vh - 52px)" } satisfies CSSProperties,
  header: { padding: "20px 28px 12px" } satisfies CSSProperties,
  title: { fontSize: 20, fontWeight: 700 } satisfies CSSProperties,
  subtitle: { fontSize: 13.5, color: "var(--text-secondary)", marginTop: 4 } satisfies CSSProperties,
  main: { flex: 1, minHeight: 0, display: "flex", borderTop: "1px solid var(--border)" } satisfies CSSProperties,
  state: { padding: "24px 28px" } satisfies CSSProperties,
  globs: { fontSize: 12.5, color: "var(--text-secondary)", marginTop: 8, wordBreak: "break-all" } satisfies CSSProperties,
  notice: {
    fontSize: 12.5,
    color: "var(--warn, #d9a441)",
    background: "var(--warn-bg, rgba(217,164,65,0.12))",
    padding: "8px 14px",
  } satisfies CSSProperties,
} as const;
