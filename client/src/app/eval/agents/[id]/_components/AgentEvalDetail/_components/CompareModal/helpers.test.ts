import { describe, it, expect } from "vitest";
import type { EvalRunSummary } from "@devdigest/shared";
import { lineDiff, configRows } from "./helpers";

describe("lineDiff", () => {
  it("marks an added line and keeps the common ones", () => {
    // one line added in the middle
    expect(lineDiff("a\nc", "a\nb\nc")).toEqual([
      { type: "same", text: "a" },
      { type: "add", text: "b" },
      { type: "same", text: "c" },
    ]);
  });

  it("marks a replaced line as a deletion plus an addition", () => {
    // old line out, new line in
    const d = lineDiff("x", "y");
    expect(d.map((l) => l.type).sort()).toEqual(["add", "del"]);
  });

  it("treats identical and empty texts sanely", () => {
    // identical → all same
    expect(lineDiff("a\nb", "a\nb").every((l) => l.type === "same")).toBe(true);
    // empty old text → everything added
    expect(lineDiff("", "a")).toEqual([{ type: "add", text: "a" }]);
  });

  it("keeps markup as plain text", () => {
    // no escaping or parsing: the text is carried verbatim
    expect(lineDiff("", "<b>x</b>")[0]!.text).toBe("<b>x</b>");
  });
});

describe("configRows", () => {
  it("flags only the values that differ", () => {
    const base = {
      provider: "openai",
      model: "m",
      agent_version: 1,
      strategy: "single-pass",
      dataset_version: 1,
      trials: 1,
      skills: [],
    } as unknown as EvalRunSummary;
    const rows = configRows(base, { ...base, agent_version: 2 });
    // only the agent version changed
    expect(rows.filter((r) => r.changed).map((r) => r.key)).toEqual(["agentVersion"]);
  });
});
