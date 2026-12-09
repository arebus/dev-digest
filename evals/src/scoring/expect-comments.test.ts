import { describe, it, expect } from "vitest";
import { everyExpectCommented, expectCommentStats } from "./expect-comments.js";

const fence = (code: string) => "Here are the tests:\n\n```ts\n" + code + "\n```\n";

describe("expectCommentStats", () => {
  it("accepts an expect with a // comment directly above it", () => {
    const out = fence(["it('x', () => {", "  // null gives an empty list", "  expect(f(null)).toEqual([]);", "});"].join("\n"));
    // one assertion, and it is commented
    expect(expectCommentStats(out)).toEqual({ total: 1, bare: [] });
  });

  it("flags the second of two expects that share one comment", () => {
    const out = fence(["// both empty", "expect(f(null)).toEqual([]);", "expect(f('x')).toEqual([]);"].join("\n"));
    // only the first expect has a comment on the line directly above it
    expect(expectCommentStats(out).bare).toEqual(["expect(f('x')).toEqual([]);"]);
  });

  it("does not count a comment above it(...) for the expect inside", () => {
    const out = fence(["// null gives an empty list", "it('null', () => {", "  expect(f(null)).toEqual([]);", "});"].join("\n"));
    // the test name / outer comment does not stand in for the expect's own comment
    expect(expectCommentStats(out).bare).toHaveLength(1);
  });

  it("treats await expect and expect.soft as assertions, asymmetric matchers as not", () => {
    const out = fence(
      [
        "// 4xx is not retried",
        "await expect(run()).rejects.toThrow('400');",
        "expect.soft(a).toBe(1);",
        "// the payload carries the id",
        "expect(body).toEqual({",
        "  id: expect.any(String),",
        "});",
      ].join("\n"),
    );
    // three assertions; expect.soft has no comment, expect.any is not counted
    expect(expectCommentStats(out)).toEqual({ total: 3, bare: ["expect.soft(a).toBe(1);"] });
  });

  it("accepts a block comment ending on the line above", () => {
    const out = fence(["/* retries twice, then gives up */", "expect(fetch).toHaveBeenCalledTimes(3);"].join("\n"));
    // a closing */ on the previous line counts as a comment
    expect(expectCommentStats(out).bare).toEqual([]);
  });

  it("ignores expect( mentioned in prose outside code fences", () => {
    const out = "I used expect(x) everywhere.\n" + fence("// ok\nexpect(1).toBe(1);");
    // only the fenced code is scanned
    expect(expectCommentStats(out).total).toBe(1);
  });
});

describe("everyExpectCommented", () => {
  it("passes with counts as evidence when every expect is commented", () => {
    // all commented → pass, evidence states the ratio
    expect(everyExpectCommented(fence("// ok\nexpect(1).toBe(1);"))).toEqual({ passed: true, evidence: "1/1 expects commented" });
  });

  it("fails and lists the bare lines otherwise", () => {
    const res = everyExpectCommented(fence("expect(1).toBe(1);"));
    // a bare expect fails the check
    expect(res.passed).toBe(false);
    // the evidence names the offending line
    expect(res.evidence).toContain("bare: expect(1).toBe(1);");
  });

  it("fails when there are no assertions at all", () => {
    // an answer with no tests cannot satisfy the rule
    expect(everyExpectCommented("no code here").passed).toBe(false);
  });
});
