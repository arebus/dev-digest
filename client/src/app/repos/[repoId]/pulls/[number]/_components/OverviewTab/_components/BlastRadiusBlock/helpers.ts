import type { BlastCaller, BlastRadius } from "@devdigest/shared";
import { GRAPH_LAYOUT, type GRAPH_KINDS, type STAT_KEYS } from "./constants";

/** Stat-row counts. Endpoints and crons count once across symbols. */
export function blastStats(blast: BlastRadius): Record<(typeof STAT_KEYS)[number], number> {
  const { changed_symbols, downstream } = blast;
  return {
    symbols: changed_symbols.length,
    callers: downstream.reduce((n, d) => n + d.callers.length, 0),
    endpoints: new Set(downstream.flatMap((d) => d.endpoints_affected)).size,
    crons: new Set(downstream.flatMap((d) => d.crons_affected)).size,
  };
}

/** Display name per changed symbol: functions and methods read as `name()`. */
export function symbolLabels(blast: BlastRadius): Map<string, string> {
  return new Map(
    blast.changed_symbols
      .filter((s) => s.kind === "function" || s.kind === "method")
      .map((s) => [s.name, `${s.name}()`]),
  );
}

export type GraphNodeKind = (typeof GRAPH_KINDS)[number];

export interface GraphNode {
  id: string;
  kind: GraphNodeKind;
  /** Cut to the column's width; `title` keeps the full text. */
  label: string;
  title: string;
  x: number;
  y: number;
  width: number;
  /** Callers only: where to link. */
  caller?: BlastCaller;
}

export interface GraphEdge {
  from: string;
  to: string;
  /** SVG path from the right side of `from` to the left side of `to`. */
  path: string;
}

type Column = keyof typeof GRAPH_LAYOUT.columns;
type Draft = Pick<GraphNode, "id" | "kind" | "title" | "caller"> & { text: string };

const truncate = (text: string, maxChars: number) =>
  text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text;

export const edgeKey = ({ from, to }: Pick<GraphEdge, "from" | "to">) => `${from}>${to}`;

/**
 * Everything upstream and downstream of a node. Each walk keeps one direction,
 * so a symbol sharing a caller with the hovered symbol stays out of its path.
 */
export function connectedPath(
  edges: GraphEdge[],
  nodeId: string,
): { nodes: Set<string>; edges: Set<string> } {
  const nodes = new Set([nodeId]);
  const onPath = new Set<string>();
  for (const [near, far] of [
    ["from", "to"],
    ["to", "from"],
  ] as const) {
    const queue = [nodeId];
    for (const id of queue) {
      for (const edge of edges) {
        if (edge[near] !== id) continue;
        onPath.add(edgeKey(edge));
        if (!nodes.has(edge[far])) {
          nodes.add(edge[far]);
          queue.push(edge[far]);
        }
      }
    }
  }
  return { nodes, edges: onPath };
}

/**
 * Three columns: changed symbol, callers, endpoints and crons. A caller is one
 * node per file and name (its first occurrence gives the line), an endpoint or
 * cron one node per value. Each column spreads its rows over the tallest one.
 */
export function buildBlastGraph(blast: BlastRadius): {
  nodes: GraphNode[];
  edges: GraphEdge[];
  height: number;
} {
  const columns: Record<Column, Map<string, Draft>> = {
    symbol: new Map(),
    caller: new Map(),
    target: new Map(),
  };
  const links = new Map<string, { from: string; to: string }>();

  const add = (column: Column, draft: Draft) => {
    if (!columns[column].has(draft.id)) columns[column].set(draft.id, draft);
    return draft.id;
  };
  const link = (from: string, to: string) => links.set(JSON.stringify([from, to]), { from, to });

  const labels = symbolLabels(blast);

  for (const { symbol, callers } of blast.downstream) {
    const label = labels.get(symbol) ?? symbol;
    const symbolId = add("symbol", {
      id: `symbol:${symbol}`,
      kind: "symbol",
      text: label,
      title: label,
    });
    for (const caller of callers) {
      const callerId = add("caller", {
        id: `caller:${JSON.stringify([caller.file, caller.name])}`,
        kind: "caller",
        text: caller.name,
        title: `${caller.name} (${caller.file}:${caller.line})`,
        caller,
      });
      link(symbolId, callerId);
      const targets = [
        { kind: "endpoint", values: caller.endpoints ?? [] },
        { kind: "cron", values: caller.crons ?? [] },
      ] as const;
      for (const { kind, values } of targets) {
        for (const value of values) {
          const id = `${kind}:${value}`;
          link(callerId, add("target", { id, kind, text: value, title: value }));
        }
      }
    }
  }

  const { rowGap, nodeHeight } = GRAPH_LAYOUT;
  const height = rowGap * Math.max(...Object.values(columns).map((c) => c.size));

  const nodes = (Object.keys(columns) as Column[]).flatMap((column) => {
    const { x, width, maxChars } = GRAPH_LAYOUT.columns[column];
    const drafts = [...columns[column].values()];
    return drafts.map(({ text, ...draft }, row): GraphNode => ({
      ...draft,
      label: truncate(text, maxChars),
      x,
      y: (height * (row + 0.5)) / drafts.length - nodeHeight / 2,
      width,
    }));
  });

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const edges = [...links.values()].map(({ from, to }): GraphEdge => {
    const source = byId.get(from)!;
    const target = byId.get(to)!;
    const x1 = source.x + source.width;
    const y1 = source.y + nodeHeight / 2;
    const y2 = target.y + nodeHeight / 2;
    const mid = (x1 + target.x) / 2;
    return { from, to, path: `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${target.x} ${y2}` };
  });

  return { nodes, edges, height };
}
