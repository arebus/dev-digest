import type { CSSProperties } from "react";

export const s = {
  page: { display: "flex", flexDirection: "column", minHeight: "calc(100vh - 52px)" } satisfies CSSProperties,
  header: {
    padding: "20px 28px 12px",
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 16,
  } satisfies CSSProperties,
  title: { fontSize: 20, fontWeight: 700 } satisfies CSSProperties,
  repoName: { color: "var(--accent)" } satisfies CSSProperties,
  subtitle: { fontSize: 13.5, color: "var(--text-secondary)", marginTop: 4 } satisfies CSSProperties,
  actions: { display: "flex", gap: 8, alignItems: "center" } satisfies CSSProperties,
  layout: { display: "flex", gap: 24, padding: "0 28px 28px", alignItems: "flex-start" } satisfies CSSProperties,
  main: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 14 } satisfies CSSProperties,
  state: { padding: "24px 28px" } satisfies CSSProperties,
  error: {
    margin: "0 28px 12px",
    padding: "8px 14px",
    fontSize: 12.5,
    color: "var(--danger, #e5534b)",
    background: "var(--danger-bg, rgba(229,83,75,0.12))",
    borderRadius: 6,
  } satisfies CSSProperties,
  progress: { margin: "0 28px 12px", fontSize: 12.5, color: "var(--text-secondary)" } satisfies CSSProperties,
  center: { display: "flex", flexDirection: "column", alignItems: "center", gap: 12 } satisfies CSSProperties,
} as const;
