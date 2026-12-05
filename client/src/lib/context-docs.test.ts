import { describe, it, expect } from "vitest";
import type { Settings } from "@devdigest/shared";
import { relativeAgo, settingsWithContextDefaults, shortenPath, CONTEXT_DOCS_DEFAULTS } from "./context-docs";

describe("settingsWithContextDefaults", () => {
  it("returns defaults when the keys are absent", () => {
    expect(settingsWithContextDefaults({} as Settings)).toEqual({
      globs: ["**/{specs,docs,insights}/**/*.md"],
      maxDocTokens: 4000,
      maxRunTokens: 12000,
    });
    expect(settingsWithContextDefaults(undefined)).toEqual(CONTEXT_DOCS_DEFAULTS);
  });
  it("uses stored values", () => {
    const s = { context_docs_globs: ["a/*.md"], context_docs_max_doc_tokens: 600, context_docs_max_run_tokens: 2000 } as Settings;
    expect(settingsWithContextDefaults(s)).toEqual({ globs: ["a/*.md"], maxDocTokens: 600, maxRunTokens: 2000 });
  });
});

describe("shortenPath", () => {
  it("keeps short paths", () => expect(shortenPath("docs/a.md", 30)).toBe("docs/a.md"));
  it("shortens in the middle, keeping the file name, within max", () => {
    const out = shortenPath("packages/server/src/modules/docs/architecture/overview.md", 32);
    expect(out.length).toBeLessThanOrEqual(32);
    expect(out.endsWith("overview.md")).toBe(true);
    expect(out).toContain("…");
  });
});

describe("relativeAgo", () => {
  const now = Date.parse("2026-12-03T12:00:00Z");
  it("formats minutes, hours, days", () => {
    expect(relativeAgo("2026-12-03T11:55:00Z", now)).toEqual({ key: "minutes", count: 5 });
    expect(relativeAgo("2026-12-03T09:00:00Z", now)).toEqual({ key: "hours", count: 3 });
    expect(relativeAgo("2026-12-01T12:00:00Z", now)).toEqual({ key: "days", count: 2 });
    expect(relativeAgo("2026-12-03T11:59:50Z", now)).toEqual({ key: "justNow", count: 0 });
  });
  it("is null without a valid timestamp", () => {
    expect(relativeAgo(null, now)).toBeNull();
    expect(relativeAgo("nope", now)).toBeNull();
  });
});
