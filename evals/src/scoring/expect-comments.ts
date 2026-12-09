/**
 * Deterministic scorer — no model. Checks the unit-testing rule "every `expect` has its own
 * behaviour comment on the line directly above it". A judge reads this rule inconsistently on
 * long outputs (dozens of expects); a line-by-line scan settles it exactly and says how many
 * were missed.
 */

export interface CheckResult {
  passed: boolean;
  /** Short, human-readable proof: the counts plus the first offending lines. */
  evidence: string;
}

// An assertion statement: `expect(…)`, `await expect(…)`, `expect.soft(…)`. Asymmetric matchers
// (`expect.any(…)`, `expect.objectContaining(…)`) and `expect.assertions(…)` are not assertions
// with a behaviour of their own, so they don't need a comment.
const ASSERTION = /^\s*(?:await\s+)?expect(?:\.soft)?\(/;
const COMMENT_END = /^\s*(?:\/\/|\*\/|.*\*\/\s*$)/;
const FENCE = /```[a-z]*\n([\s\S]*?)```/gi;

/** Code from the reply's fenced blocks; the whole reply when it has none. */
function codeOf(output: string): string {
  const blocks = [...output.matchAll(FENCE)].map((m) => m[1]);
  return blocks.length ? blocks.join("\n") : output;
}

export interface ExpectCommentStats {
  total: number;
  bare: string[];
}

export function expectCommentStats(output: string): ExpectCommentStats {
  const lines = codeOf(output).split("\n");
  const bare: string[] = [];
  let total = 0;
  lines.forEach((line, i) => {
    if (!ASSERTION.test(line)) return;
    total++;
    const prev = i > 0 ? lines[i - 1] : "";
    if (!COMMENT_END.test(prev)) bare.push(line.trim());
  });
  return { total, bare };
}

/** Passes when there is at least one assertion and every one has a comment directly above it. */
export function everyExpectCommented(output: string): CheckResult {
  const { total, bare } = expectCommentStats(output);
  if (total === 0) return { passed: false, evidence: "no expect(...) assertions found" };
  const head = `${total - bare.length}/${total} expects commented`;
  if (bare.length === 0) return { passed: true, evidence: head };
  const shown = bare.slice(0, 3).join(" | ");
  const more = bare.length > 3 ? ` (+${bare.length - 3} more)` : "";
  return { passed: false, evidence: `${head}; bare: ${shown}${more}` };
}
