/* BlastGraph — changed symbols, their callers and the endpoints and cron jobs
   behind them, as a three-column SVG with a legend. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { BlastRadius } from "@devdigest/shared";
import { githubBlobUrl } from "@/lib/github-urls";
import { GRAPH_COLORS, GRAPH_KINDS, GRAPH_LAYOUT } from "../../constants";
import { buildBlastGraph, type GraphNode } from "../../helpers";
import { s, dotFor, nodeFor } from "./styles";

interface BlastGraphProps {
  blast: BlastRadius;
  repoFullName: string | null;
  headSha: string;
}

export function BlastGraph({ blast, repoFullName, headSha }: BlastGraphProps) {
  const t = useTranslations("blast");
  if (blast.downstream.length === 0) return <span style={s.empty}>{t("graph.empty")}</span>;

  const { nodes, edges, height } = buildBlastGraph(blast);

  return (
    <div style={s.root}>
      <div style={s.scroll}>
        <svg
          role="img"
          aria-label={t("graph.ariaLabel")}
          viewBox={`0 0 ${GRAPH_LAYOUT.width} ${height}`}
          style={s.svg}
        >
          {edges.map((edge) => (
            <path key={`${edge.from}>${edge.to}`} d={edge.path} style={s.edge} />
          ))}
          {nodes.map((node) =>
            node.caller && repoFullName ? (
              <a
                key={node.id}
                href={githubBlobUrl(repoFullName, headSha, node.caller.file, node.caller.line)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <NodeShape node={node} />
              </a>
            ) : (
              <g key={node.id}>
                <NodeShape node={node} />
              </g>
            ),
          )}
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
