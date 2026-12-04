import { describe, it, expect } from "vitest";
import { ApiError } from "@/lib/api";
import { generateErrorKey, hasResyncReason, subtitleSha, tourPaths, tourToMarkdown } from "./helpers";
import { TOUR } from "./testFixtures";

const labels = {
  title: "Onboarding for acme/x",
  commit: "Commit",
  generated: "Generated",
  sections: { architecture: "Arch", critical: "Crit", run: "Run", reading: "Read", tasks: "Tasks" },
};

describe("helpers", () => {
  it("subtitleSha prefers the index sha and falls back to the commit sha", () => {
    expect(subtitleSha(TOUR)).toBe("idx1234");
    expect(subtitleSha({ ...TOUR, index_sha: "" })).toBe("commit9");
  });

  it("maps generate errors by status and code", () => {
    expect(generateErrorKey(new ApiError("x", 409, "generation_in_progress"))).toBe("inProgress");
    expect(generateErrorKey(new ApiError("x", 409, "repo_not_ready"))).toBe("notReady");
    expect(generateErrorKey(new ApiError("x", 429, "internal_error"))).toBe("rateLimited");
    expect(generateErrorKey(new ApiError("x", 500))).toBe("server");
    expect(generateErrorKey(new ApiError("x", 0, "network_error"))).toBe("network");
    expect(generateErrorKey(new TypeError("x"))).toBe("network");
  });

  it("offers resync only for index reasons", () => {
    expect(hasResyncReason(["flag_off"])).toBe(false);
    expect(hasResyncReason(["flag_off", "index_partial"])).toBe(true);
    expect(hasResyncReason(["llm_failed"])).toBe(false);
  });

  it("collects every shown path", () => {
    expect(tourPaths(TOUR).has("src/server.ts")).toBe(true);
    expect(tourPaths(TOUR).size).toBe(2);
  });

  it("exports five sections, a mermaid fence, sha and time", () => {
    const md = tourToMarkdown(TOUR, labels);
    expect(md.match(/^## /gm)).toHaveLength(5);
    expect(md).toContain("```mermaid\nflowchart TD");
    expect(md).toContain("commit9876543");
    expect(md).toContain(TOUR.generated_at);
    expect(md.indexOf("## Arch")).toBeLessThan(md.indexOf("## Tasks"));
  });

  it("keeps a section's note in the export when it has no items", () => {
    const md = tourToMarkdown({ ...TOUR, first_tasks: { items: [], note: "Needs the model" } }, labels);
    expect(md).toContain("_Needs the model_");
  });
});
