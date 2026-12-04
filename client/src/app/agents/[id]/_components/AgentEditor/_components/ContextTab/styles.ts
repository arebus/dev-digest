import type { CSSProperties } from "react";

export const s = {
  title: { fontSize: 16, fontWeight: 700 } satisfies CSSProperties,
  note: { fontSize: 12.5, color: "var(--text-muted)", marginTop: 10 } satisfies CSSProperties,
} as const;
