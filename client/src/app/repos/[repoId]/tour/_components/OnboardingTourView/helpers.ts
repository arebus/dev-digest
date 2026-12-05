/* Pure helpers for the Onboarding Tour view (no React, no I/O). */
import type { OnboardingStatusReason, OnboardingTour } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { RESYNC_REASONS, SECTION_ORDER, SHORT_SHA_LEN, type SectionId } from "./constants";

export function shortSha(sha: string): string {
  return sha.slice(0, SHORT_SHA_LEN);
}

/** Subtitle sha: the index sha, falling back to the commit sha when there was no index. */
export function subtitleSha(tour: Pick<OnboardingTour, "index_sha" | "commit_sha">): string {
  return shortSha(tour.index_sha || tour.commit_sha);
}

export type GenerateErrorKey = "inProgress" | "notReady" | "rateLimited" | "server" | "network";

/** Map a failed generate request to the i18n key under `errors.*`. */
export function generateErrorKey(err: unknown): GenerateErrorKey {
  if (!(err instanceof ApiError)) return "network";
  if (err.status === 409 && err.code === "generation_in_progress") return "inProgress";
  if (err.status === 409 && err.code === "repo_not_ready") return "notReady";
  if (err.status === 429) return "rateLimited";
  if (err.status === 0) return "network";
  return "server";
}

export function hasResyncReason(reasons: readonly OnboardingStatusReason[]): boolean {
  return reasons.some((r) => RESYNC_REASONS.includes(r));
}

/** Every file path shown anywhere in the tour (the set a diagram node click may open). */
export function tourPaths(tour: OnboardingTour): Set<string> {
  const out = new Set<string>();
  for (const i of tour.critical_paths.items) out.add(i.path);
  for (const i of tour.reading_path.items) out.add(i.path);
  for (const t of tour.first_tasks.items) for (const f of t.files) out.add(f);
  return out;
}

export function sectionNote(tour: OnboardingTour, id: SectionId): string | null {
  switch (id) {
    case "architecture":
      return tour.architecture.note;
    case "critical":
      return tour.critical_paths.note;
    case "run":
      return tour.run_steps.note;
    case "reading":
      return tour.reading_path.note;
    case "tasks":
      return tour.first_tasks.note;
  }
}

export interface MarkdownLabels {
  title: string;
  commit: string;
  generated: string;
  sections: Record<SectionId, string>;
}

function sectionBody(tour: OnboardingTour, id: SectionId): string {
  switch (id) {
    case "architecture": {
      const parts = [tour.architecture.body.trim()];
      if (tour.architecture.diagram) parts.push("```mermaid\n" + tour.architecture.diagram.trim() + "\n```");
      return parts.filter(Boolean).join("\n\n");
    }
    case "critical":
      return tour.critical_paths.items
        .map((i) => `- \`${i.path}\`${i.reason ? ` — ${i.reason}` : ""}`)
        .join("\n");
    case "run":
      return tour.run_steps.items.map((s, n) => `${n + 1}. \`${s.command}\``).join("\n");
    case "reading":
      return tour.reading_path.items
        .map((s, n) => `${n + 1}. \`${s.path}\`${s.why ? ` — ${s.why}` : ""}`)
        .join("\n");
    case "tasks":
      return tour.first_tasks.items
        .map((t) => `- **${t.title}** (${t.difficulty}) — ${t.why}\n  ${t.files.map((f) => `\`${f}\``).join(", ")}`)
        .join("\n");
  }
}

/** One Markdown document: five sections, the diagram as a mermaid fence, commit sha and time. */
export function tourToMarkdown(tour: OnboardingTour, labels: MarkdownLabels): string {
  const head = [
    `# ${labels.title}`,
    "",
    `${labels.commit}: \`${tour.commit_sha}\``,
    `${labels.generated}: ${tour.generated_at}`,
  ];
  const sections = SECTION_ORDER.map((id) => {
    const body = sectionBody(tour, id);
    const note = sectionNote(tour, id);
    const content = [body, note ? `_${note}_` : ""].filter(Boolean).join("\n\n");
    return `## ${labels.sections[id]}\n\n${content}`.trimEnd();
  });
  return [...head, "", ...sections.flatMap((s) => [s, ""])].join("\n");
}
