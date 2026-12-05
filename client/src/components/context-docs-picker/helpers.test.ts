import { describe, it, expect } from "vitest";
import type { ContextDoc } from "@devdigest/shared";
import { attachedTotal, buildRows, capWarnings, dedupePaths, dropOn, serializesAs, toggleAttached } from "./helpers";

const doc = (path: string, tokens: number): ContextDoc => ({
  path,
  folder: path.slice(0, path.lastIndexOf("/") + 1),
  category: "docs",
  size_bytes: tokens * 4,
  tokens,
  used_by_agents: 0,
});
const DOCS = [doc("docs/a.md", 100), doc("docs/b.md", 200), doc("specs/c.md", 300)];

describe("attachedTotal", () => {
  it("sums own + inherited after removing duplicate paths", () => {
    expect(attachedTotal(DOCS, ["docs/a.md", "docs/b.md"], ["docs/b.md", "specs/c.md"])).toBe(600);
  });
  it("counts a path missing from the list as 0 tokens", () => {
    expect(attachedTotal(DOCS, ["docs/a.md", "gone/x.md"])).toBe(100);
  });
});

describe("capWarnings", () => {
  const caps = { maxDocTokens: 250, maxRunTokens: 400 };
  it("is empty within the caps", () => {
    expect(capWarnings(DOCS, ["docs/a.md", "docs/b.md"], { maxDocTokens: 500, maxRunTokens: 1000 })).toEqual([]);
  });
  it("warns about a document over the per-document cap", () => {
    expect(capWarnings(DOCS, ["specs/c.md"], { maxDocTokens: 250, maxRunTokens: 1000 })).toEqual([
      { kind: "doc", path: "specs/c.md", tokens: 300, cap: 250 },
    ]);
  });
  it("names the position from which documents are skipped for the per-run cap", () => {
    const w = capWarnings(DOCS, ["docs/a.md", "docs/b.md", "specs/c.md"], caps);
    // a=100, b=200 (running 300), c capped at 250 -> 550 > 400 -> skipped from position 3
    expect(w).toContainEqual({ kind: "run", total: 600, cap: 400, position: 3, skipped: ["specs/c.md"] });
    expect(w).toContainEqual({ kind: "doc", path: "specs/c.md", tokens: 300, cap: 250 });
  });
  it("ignores missing paths and duplicates", () => {
    expect(capWarnings(DOCS, ["gone.md", "docs/a.md", "docs/a.md"], caps)).toEqual([]);
  });
});

describe("serializesAs", () => {
  it("is the heading followed by the paths in order", () => {
    expect(serializesAs(["specs/c.md", "docs/a.md"])).toBe("## Project context\n- specs/c.md\n- docs/a.md");
  });
});

describe("list helpers", () => {
  it("buildRows puts attached first (incl. missing), then the rest", () => {
    const rows = buildRows(DOCS, ["specs/c.md", "gone.md"]);
    expect(rows.map((r) => [r.path, r.attached, r.doc !== null])).toEqual([
      ["specs/c.md", true, true],
      ["gone.md", true, false],
      ["docs/a.md", false, true],
      ["docs/b.md", false, true],
    ]);
  });
  it("toggle appends / removes; dropOn moves", () => {
    expect(toggleAttached(["a"], "b", true)).toEqual(["a", "b"]);
    expect(toggleAttached(["a", "b"], "a", false)).toEqual(["b"]);
    expect(dropOn(["a", "b", "c"], "c", "a")).toEqual(["c", "a", "b"]);
  });
  it("dedupePaths keeps first occurrence", () => {
    expect(dedupePaths(["a", "b"], ["b", "c"])).toEqual(["a", "b", "c"]);
  });
});
