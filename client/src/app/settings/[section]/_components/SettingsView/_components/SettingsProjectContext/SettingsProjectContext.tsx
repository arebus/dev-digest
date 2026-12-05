/* Settings → Project Context. Workspace-wide search globs and the per-document
   / per-run token caps, each with its default shown. Save sends all three keys
   in one PUT; "Reset to defaults" PUTs the defaults. A server 422 keeps the form. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, IconBtn, Skeleton, TextInput } from "@devdigest/ui";
import { CONTEXT_DOCS_DEFAULTS, settingsWithContextDefaults, type ContextDocsSettings } from "@/lib/context-docs";
import { useSettings, useUpdateSettings } from "@/lib/hooks";
import { ApiError } from "@/lib/api";
import { SectionTitle } from "../SectionTitle";
import { toFormValues, validate, type FormValues } from "./helpers";
import { s } from "./styles";

const MAX_GLOBS = 10;

function ProjectContextForm({
  initial,
  update,
}: {
  initial: ContextDocsSettings;
  update: ReturnType<typeof useUpdateSettings>;
}) {
  const t = useTranslations("settings");
  const [values, setValues] = React.useState<FormValues>(() => toFormValues(initial));
  const [submitted, setSubmitted] = React.useState(false);
  const { patch, errors } = validate(values, t("projectContext.notInteger"));
  const shown = submitted ? errors : { globs: {}, any: false };
  const serverError =
    update.error instanceof ApiError ? update.error.message : update.error ? String(update.error) : null;

  const save = () => {
    setSubmitted(true);
    if (errors.any) return;
    update.mutate(patch);
  };
  const reset = () => {
    setSubmitted(false);
    setValues(toFormValues(CONTEXT_DOCS_DEFAULTS));
    update.mutate({
      context_docs_globs: [...CONTEXT_DOCS_DEFAULTS.globs],
      context_docs_max_doc_tokens: CONTEXT_DOCS_DEFAULTS.maxDocTokens,
      context_docs_max_run_tokens: CONTEXT_DOCS_DEFAULTS.maxRunTokens,
    });
  };
  const setGlob = (i: number, v: string) => setValues((p) => ({ ...p, globs: p.globs.map((g, j) => (j === i ? v : g)) }));

  return (
    <div style={s.wrap}>
      <SectionTitle title={t("projectContext.title")} body={t("projectContext.body")} />

      <div style={s.field}>
        <span style={s.label} id="pc-globs-label">
          {t("projectContext.globsLabel")}
        </span>
        <div role="group" aria-labelledby="pc-globs-label">
          {values.globs.map((g, i) => (
            <div key={i}>
              <div style={s.globRow}>
                <div style={s.grow}>
                  <TextInput
                    mono
                    value={g}
                    aria-label={t("projectContext.globAria", { n: i + 1 })}
                    onChange={(v) => setGlob(i, v)}
                  />
                </div>
                <IconBtn
                  icon="X"
                  label={t("projectContext.removeGlob", { n: i + 1 })}
                  onClick={() => setValues((p) => ({ ...p, globs: p.globs.filter((_, j) => j !== i) }))}
                />
              </div>
              {shown.globs[i] && (
                <div role="alert" style={s.fieldError}>
                  {shown.globs[i]}
                </div>
              )}
            </div>
          ))}
        </div>
        {shown.globList && (
          <div role="alert" style={s.fieldError}>
            {shown.globList}
          </div>
        )}
        <Button
          kind="ghost"
          size="sm"
          icon="Plus"
          disabled={values.globs.length >= MAX_GLOBS}
          onClick={() => setValues((p) => ({ ...p, globs: [...p.globs, ""] }))}
        >
          {t("projectContext.addGlob")}
        </Button>
        <div style={s.hint}>
          {t("projectContext.globsHint")} {t("projectContext.defaultValue", { value: CONTEXT_DOCS_DEFAULTS.globs.join(", ") })}
        </div>
      </div>

      <div style={s.field}>
        <label style={s.label} htmlFor="pc-max-doc">
          {t("projectContext.maxDocLabel")}
        </label>
        <TextInput
          id="pc-max-doc"
          type="number"
          value={values.maxDoc}
          onChange={(v) => setValues((p) => ({ ...p, maxDoc: v }))}
        />
        {shown.maxDoc && (
          <div role="alert" style={s.fieldError}>
            {shown.maxDoc}
          </div>
        )}
        <div style={s.hint}>
          {t("projectContext.maxDocHint")} {t("projectContext.defaultValue", { value: CONTEXT_DOCS_DEFAULTS.maxDocTokens })}
        </div>
      </div>

      <div style={s.field}>
        <label style={s.label} htmlFor="pc-max-run">
          {t("projectContext.maxRunLabel")}
        </label>
        <TextInput
          id="pc-max-run"
          type="number"
          value={values.maxRun}
          onChange={(v) => setValues((p) => ({ ...p, maxRun: v }))}
        />
        {shown.maxRun && (
          <div role="alert" style={s.fieldError}>
            {shown.maxRun}
          </div>
        )}
        <div style={s.hint}>
          {t("projectContext.maxRunHint")} {t("projectContext.defaultValue", { value: CONTEXT_DOCS_DEFAULTS.maxRunTokens })}
        </div>
      </div>

      {serverError && (
        <div role="alert" style={s.error}>
          {serverError}
        </div>
      )}
      <div style={s.actions}>
        <Button kind="primary" loading={update.isPending} onClick={save}>
          {update.isPending ? t("projectContext.saving") : t("projectContext.save")}
        </Button>
        <Button kind="ghost" disabled={update.isPending} onClick={reset}>
          {t("projectContext.reset")}
        </Button>
        {update.isSuccess && !update.isPending && <span style={s.saved}>{t("projectContext.saved")}</span>}
      </div>
    </div>
  );
}

export function SettingsProjectContext() {
  const { data, isLoading } = useSettings();
  // the mutation lives here so "Saved" / errors survive the remount below
  const update = useUpdateSettings();
  if (isLoading) return <Skeleton height={200} />;
  const initial = settingsWithContextDefaults(data);
  // remount on a saved/reset change so the form follows the stored values
  return <ProjectContextForm key={JSON.stringify(initial)} initial={initial} update={update} />;
}
