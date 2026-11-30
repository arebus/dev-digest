import { describe, it, expect } from "vitest";
import { blastStats } from "./helpers";

const impact = (symbol: string, endpoints: string[], crons: string[], callers: number) => ({
  symbol,
  callers: Array.from({ length: callers }, (_, i) => ({ name: "fn", file: "a.ts", line: i + 1 })),
  endpoints_affected: endpoints,
  crons_affected: crons,
});

describe("blastStats", () => {
  it("counts shared endpoints and crons once and sums callers", () => {
    expect(
      blastStats({
        changed_symbols: ["a", "b", "c"].map((name) => ({ name, file: "x.ts", kind: "function" })),
        downstream: [
          impact("a", ["GET /a", "GET /b"], ["nightly"], 2),
          impact("b", ["GET /a"], ["nightly"], 1),
        ],
        summary: "",
      }),
    ).toEqual({ symbols: 3, callers: 3, endpoints: 2, crons: 1 });
  });
});
