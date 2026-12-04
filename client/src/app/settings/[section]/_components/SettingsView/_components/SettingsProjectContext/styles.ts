import type { CSSProperties } from "react";

export const s = {
  wrap: { maxWidth: 640 } satisfies CSSProperties,
  globRow: { display: "flex", alignItems: "flex-start", gap: 8, marginBottom: 8 } satisfies CSSProperties,
  grow: { flex: 1, minWidth: 0 } satisfies CSSProperties,
  label: { display: "block", fontSize: 13, fontWeight: 600, color: "var(--text-secondary)", marginBottom: 8 } satisfies CSSProperties,
  hint: { fontSize: 12, color: "var(--text-muted)", marginTop: 6, lineHeight: 1.45 } satisfies CSSProperties,
  fieldError: { fontSize: 12, color: "var(--crit)", marginTop: 4 } satisfies CSSProperties,
  field: { marginBottom: 20 } satisfies CSSProperties,
  actions: { display: "flex", alignItems: "center", gap: 10, marginTop: 8 } satisfies CSSProperties,
  error: {
    fontSize: 13,
    color: "var(--crit)",
    background: "var(--crit-bg)",
    borderRadius: 8,
    padding: "8px 12px",
    marginBottom: 14,
  } satisfies CSSProperties,
  saved: { fontSize: 13, color: "var(--ok)" } satisfies CSSProperties,
} as const;
