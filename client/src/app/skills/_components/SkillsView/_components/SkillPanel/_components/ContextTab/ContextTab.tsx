/* ContextTab — project documents this skill brings along for the active
   repository; any agent using the skill inherits them. Every change PUTs the
   full ordered list. Shows how the list serializes into the prompt. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { ContextDocList, SkillListItem } from "@devdigest/shared";
import { ContextDocsGate, ContextDocsPicker, serializesAs } from "@/components/context-docs-picker";
import { useSetSkillContextDocs, useSkillContextDocs } from "@/lib/hooks/context-docs";
import { s } from "./styles";

function SkillDocs({ skill, repoId, list }: { skill: SkillListItem; repoId: string; list: ContextDocList }) {
  const t = useTranslations("context");
  const q = useSkillContextDocs(skill.id, repoId);
  const save = useSetSkillContextDocs(skill.id, repoId);
  if (q.isLoading) return null;
  const attached = q.data?.paths ?? [];
  return (
    <ContextDocsPicker
      repoId={repoId}
      docs={list.docs}
      attached={attached}
      badge={t("picker.attachedCount", { count: attached.length })}
      onChange={(paths) => save.mutate(paths)}
      caps={{ maxDocTokens: list.max_doc_tokens, maxRunTokens: list.max_run_tokens }}
      saveFailed={save.isError}
      header={<h2 style={s.title}>{t("skillTab.heading")}</h2>}
      hint={t("skillTab.hint")}
    >
      <div style={s.box}>
        <div style={s.boxLabel}>{t("skillTab.serializesAs")}</div>
        <pre className="mono" data-testid="serializes-as" style={s.pre}>
          {serializesAs(attached)}
        </pre>
      </div>
    </ContextDocsPicker>
  );
}

export function ContextTab({ skill }: { skill: SkillListItem }) {
  return <ContextDocsGate>{({ repoId, list }) => <SkillDocs skill={skill} repoId={repoId} list={list} />}</ContextDocsGate>;
}
