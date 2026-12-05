import type { CSSProperties } from "react";

export const s = {
  wrap: {
    borderTop: "1px solid var(--border)",
    paddingTop: 12,
    fontSize: 12.5,
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  title: { fontWeight: 600, marginBottom: 4 } satisfies CSSProperties,
  list: { margin: 0, paddingLeft: 18, overflowWrap: "anywhere" } satisfies CSSProperties,
} as const;
