/* BlastGraph — changed symbols, their callers and the endpoints and cron jobs
   behind them, as a three-column SVG with a legend. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { BlastRadius } from "@devdigest/shared";
import { githubBlobUrl } from "@/lib/github-urls";
import { GRAPH_COLORS, GRAPH_KINDS, GRAPH_LAYOUT } from "../../constants";
import { buildBlastGraph, connectedPath, edgeKey, type GraphNode } from "../../helpers";
import { s, dotFor, edgeFor, groupFor, nodeFor } from "./styles";

interface BlastGraphProps {
  blast: BlastRadius;
  repoFullName: string | null;
  headSha: string;
}

export function BlastGraph({ blast, repoFullName, headSha }: BlastGraphProps) {
  const t = useTranslations("blast");
  const [activeId, setActiveId] = React.useState<string | null>(null);
  if (blast.downstream.length === 0) return <span style={s.empty}>{t("graph.empty")}</span>;

  const { nodes, edges, height } = buildBlastGraph(blast);
  // A refetch can drop the hovered node; then nothing is highlighted.
  const path = nodes.some((node) => node.id === activeId)
    ? connectedPath(edges, activeId!)
    : null;
  // Highlighted edges are drawn last, so they sit above the dimmed ones.
  const drawnEdges = path
    ? [...edges].sort(
        (a, b) => Number(path.edges.has(edgeKey(a))) - Number(path.edges.has(edgeKey(b))),
      )
    : edges;

  const hover = (id: string) => ({
    onMouseEnter: () => setActiveId(id),
    onMouseLeave: () => setActiveId(null),
    onFocus: () => setActiveId(id),
    onBlur: () => setActiveId(null),
  });

  return (
    <div style={s.root}>
      <div style={s.scroll}>
        <svg
          role="img"
          aria-label={t("graph.ariaLabel")}
          viewBox={`0 0 ${GRAPH_LAYOUT.width} ${height}`}
          style={s.svg}
        >
          {drawnEdges.map((edge) => {
            const active = path?.edges.has(edgeKey(edge));
            return (
              <path key={edgeKey(edge)} d={edge.path} data-active={active} style={edgeFor(active)} />
            );
          })}
          {nodes.map((node) => {
            const active = path?.nodes.has(node.id);
            const shared = { ...hover(node.id), "data-active": active, style: groupFor(active) };
            return node.caller && repoFullName ? (
              <a
                key={node.id}
                {...shared}
                href={githubBlobUrl(repoFullName, headSha, node.caller.file, node.caller.line)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <NodeShape node={node} />
              </a>
            ) : (
              <g key={node.id} {...shared}>
                <NodeShape node={node} />
              </g>
            );
          })}
        </svg>
      </div>
      <ul style={s.legend}>
        {GRAPH_KINDS.map((kind) => (
          <li key={kind} style={s.legendItem}>
            <span aria-hidden style={dotFor(GRAPH_COLORS[kind])} />
            {t(`legend.${kind}`)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function NodeShape({ node }: { node: GraphNode }) {
  const { nodeHeight } = GRAPH_LAYOUT;
  return (
    <>
      <title>{node.title}</title>
      <rect
        x={node.x}
        y={node.y}
        width={node.width}
        height={nodeHeight}
        rx={6}
        style={nodeFor(GRAPH_COLORS[node.kind])}
      />
      <text
        className="mono"
        x={node.x + node.width / 2}
        y={node.y + nodeHeight / 2}
        textAnchor="middle"
        dominantBaseline="central"
        style={s.label}
      >
        {node.label}
      </text>
    </>
  );
}
