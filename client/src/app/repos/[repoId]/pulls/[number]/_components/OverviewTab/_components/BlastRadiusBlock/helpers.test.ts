import { describe, it, expect } from "vitest";
import type { BlastRadius } from "@devdigest/shared";
import { GRAPH_LAYOUT } from "./constants";
import { blastStats, buildBlastGraph, connectedPath } from "./helpers";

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

describe("buildBlastGraph", () => {
  const shared = {
    name: "list",
    file: "src/routes.ts",
    line: 12,
    endpoints: ["GET /a/very/long/path/that/does/not/fit"],
    crons: ["nightly"],
  };
  const group = (symbol: string, callers: BlastRadius["downstream"][number]["callers"]) => ({
    symbol,
    callers,
    endpoints_affected: [],
    crons_affected: [],
  });
  const graph = (...downstream: BlastRadius["downstream"]) =>
    buildBlastGraph({ changed_symbols: [], downstream, summary: "" });
  const pairs = ({ edges, nodes }: ReturnType<typeof buildBlastGraph>) => {
    const title = (id: string) => nodes.find((n) => n.id === id)!.title;
    return edges.map((e) => `${title(e.from)} > ${title(e.to)}`);
  };

  it("draws a caller shared by two symbols once, with each edge once", () => {
    const result = graph(
      group("a", [shared, { ...shared, line: 40 }]),
      group("b", [{ ...shared, line: 30 }, { name: "list", file: "src/other.ts", line: 1 }]),
    );
    const endpoint = shared.endpoints[0]!;
    const caller = "list (src/routes.ts:12)";
    const other = "list (src/other.ts:1)";

    expect(result.nodes.map((n) => [n.kind, n.title])).toEqual([
      ["symbol", "a"],
      ["symbol", "b"],
      ["caller", caller],
      ["caller", other],
      ["endpoint", endpoint],
      ["cron", "nightly"],
    ]);
    expect(pairs(result)).toEqual([
      `a > ${caller}`,
      `${caller} > ${endpoint}`,
      `${caller} > nightly`,
      `b > ${caller}`,
      `b > ${other}`,
    ]);
    const node = result.nodes.find((n) => n.kind === "endpoint")!;
    expect(node.label).toHaveLength(GRAPH_LAYOUT.columns.target.maxChars);
    expect(node.label.endsWith("…")).toBe(true);
  });

  it("grows with the tallest column without overlapping or leaving the viewBox", () => {
    const callers = Array.from({ length: 20 }, (_, i) => ({
      name: `fn${i}`,
      file: "a.ts",
      line: i + 1,
      endpoints: [`GET /${i % 12}`],
    }));
    const { nodes, height } = graph(group("a", callers), group("b", callers.slice(0, 3)));

    expect(height).toBe(20 * GRAPH_LAYOUT.rowGap);
    for (const node of nodes) {
      expect(node.y).toBeGreaterThanOrEqual(0);
      expect(node.y + GRAPH_LAYOUT.nodeHeight).toBeLessThanOrEqual(height);
      expect(node.x + node.width).toBeLessThan(GRAPH_LAYOUT.width);
    }
    for (const x of new Set(nodes.map((n) => n.x))) {
      const ys = nodes.filter((n) => n.x === x).map((n) => n.y);
      ys.slice(1).forEach((y, i) => {
        expect(y - ys[i]!).toBeGreaterThanOrEqual(GRAPH_LAYOUT.nodeHeight);
      });
    }
  });

  it("centres a lone symbol and draws no target edges for callers without facts", () => {
    const result = graph(
      group("a", [
        { name: "x", file: "x.ts", line: 1 },
        { name: "y", file: "y.ts", line: 2 },
      ]),
    );
    const [symbol] = result.nodes;
    expect(symbol!.y + GRAPH_LAYOUT.nodeHeight / 2).toBe(result.height / 2);
    expect(pairs(result)).toEqual(["a > x (x.ts:1)", "a > y (y.ts:2)"]);
  });
});

describe("connectedPath", () => {
  const edges = [
    ["symbol:a", "caller:shared"],
    ["symbol:b", "caller:shared"],
    ["symbol:b", "caller:own"],
    ["caller:shared", "endpoint:x"],
  ].map(([from, to]) => ({ from: from!, to: to!, path: "" }));
  const nodesOf = (id: string) => [...connectedPath(edges, id).nodes].sort();

  it("follows one direction from a symbol, past a caller shared with another", () => {
    expect(nodesOf("symbol:a")).toEqual(["caller:shared", "endpoint:x", "symbol:a"]);
    expect([...connectedPath(edges, "symbol:a").edges]).toEqual([
      "symbol:a>caller:shared",
      "caller:shared>endpoint:x",
    ]);
  });

  it("reaches both sides of a caller and walks back from an endpoint", () => {
    const all = ["caller:shared", "endpoint:x", "symbol:a", "symbol:b"];
    expect(nodesOf("caller:shared")).toEqual(all);
    expect(nodesOf("endpoint:x")).toEqual(all);
    expect(connectedPath(edges, "endpoint:x").edges.has("symbol:b>caller:own")).toBe(false);
  });
});
