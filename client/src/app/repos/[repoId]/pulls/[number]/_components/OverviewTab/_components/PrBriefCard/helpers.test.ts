import { describe, it, expect } from "vitest";
import { shortenPath, isInDiff, missingInputLabelKey } from "./helpers";

describe("brief card helpers", () => {
  it("keeps short paths and shortens long ones from the left", () => {
    expect(shortenPath("a/b.ts", 20)).toBe("a/b.ts");
    const out = shortenPath("src/very/long/path/to/file.ts", 12);
    expect(out).toHaveLength(12);
    expect(out.startsWith("…")).toBe(true);
    expect(out.endsWith("file.ts")).toBe(true);
  });
  it("matches changed files exactly", () => {
    expect(isInDiff("a.ts", ["a.ts"])).toBe(true);
    expect(isInDiff("b.ts", ["a.ts"])).toBe(false);
  });
  it("builds message keys per input and status", () => {
    expect(missingInputLabelKey({ input: "blast", status: "degraded", reason: null })).toEqual({
      input: "missing.input.blast",
      status: "missing.status.degraded",
    });
  });
});
