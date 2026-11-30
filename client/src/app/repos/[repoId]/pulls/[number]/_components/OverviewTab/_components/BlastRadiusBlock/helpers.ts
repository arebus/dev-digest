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

  for (const { symbol, callers } of blast.downstream) {
    const symbolId = add("symbol", {
      id: `symbol:${symbol}`,
      kind: "symbol",
      text: symbol,
      title: symbol,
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
