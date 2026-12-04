/* ContextTab — project documents attached to this agent for the active
   repository. Every change PUTs the full ordered list; inherited skill
   documents are shown read-only below. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { Agent, ContextDocList } from "@devdigest/shared";
import { ContextDocsGate, ContextDocsPicker } from "@/components/context-docs-picker";
import { useAgentContextDocs, useSetAgentContextDocs } from "@/lib/hooks/context-docs";
import { s } from "./styles";

function AgentDocs({
  agent,
  repoId,
  list,
}: {
  agent: Agent;
  repoId: string;
  list: ContextDocList;
}) {
  const t = useTranslations("context");
  const q = useAgentContextDocs(agent.id, repoId);
  const save = useSetAgentContextDocs(agent.id, repoId);
  if (q.isLoading) return null;
  const attached = q.data?.paths ?? [];
  return (
    <ContextDocsPicker
      repoId={repoId}
      docs={list.docs}
      attached={attached}
      onChange={(paths) => save.mutate(paths)}
      caps={{ maxDocTokens: list.max_doc_tokens, maxRunTokens: list.max_run_tokens }}
      inherited={q.data?.inherited ?? []}
      saveFailed={save.isError}
      header={<h2 style={s.title}>{t("picker.heading")}</h2>}
      hint={t("agentTab.hint")}
    >
      {agent.strategy !== "single-pass" && (
        <p role="note" style={s.note}>
          {t("agentTab.chunkNote", { strategy: agent.strategy })}
        </p>
      )}
    </ContextDocsPicker>
  );
}

export function ContextTab({ agent }: { agent: Agent }) {
  return <ContextDocsGate>{({ repoId, list }) => <AgentDocs agent={agent} repoId={repoId} list={list} />}</ContextDocsGate>;
}
