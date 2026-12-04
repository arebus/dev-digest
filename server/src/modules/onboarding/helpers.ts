import { z } from 'zod';
import type {
  ChatMessage,
  OnboardingCriticalPath,
  OnboardingFirstTask,
  OnboardingMode,
  OnboardingReadingStep,
  OnboardingRunStep,
  OnboardingStatusReason,
} from '@devdigest/shared';
import {
  INJECTION_GUARD,
  describeSection,
  wrapUntrusted,
  type CountTokens,
  type PromptSectionMeta,
} from '../../platform/prompt.js';
import { ConfigError } from '../../platform/errors.js';
import {
  COMPOSE_FILES,
  ENV_EXAMPLE,
  LOCKFILE_INSTALL,
  LOCKFILE_PM,
  MAX_COMMAND_CHARS,
  MAX_CRITICAL_PATHS,
  MAX_DIAGRAM_CHARS,
  MAX_EXCERPTS,
  MAX_FIRST_TASKS,
  MAX_READING_PATH,
  MAX_RUN_STEPS,
  MAX_TASK_FILES,
  SCRIPT_ORDER,
  SECTION_NOTES,
} from './constants.js';

/** What the model returns. Local to the module, not a wire contract. Caps are applied in code. */
export const OnboardingLlmOutput = z.object({
  architecture_markdown: z.string(),
  diagram: z.string().nullable(),
  critical_path_reasons: z.array(z.object({ path: z.string(), reason: z.string() })),
  reading_path_whys: z.array(z.object({ path: z.string(), why: z.string() })),
  run_commands: z.array(z.string()),
  first_tasks: z.array(
    z.object({
      title: z.string(),
      why: z.string(),
      files: z.array(z.string()),
      difficulty: z.enum(['easy', 'medium']),
    }),
  ),
});
export type OnboardingLlmOutput = z.infer<typeof OnboardingLlmOutput>;

// ---- Index readiness ----

export function indexReason(
  flagOn: boolean,
  state: { status: string; lastIndexedSha: string },
): OnboardingStatusReason | null {
  if (!flagOn) return 'flag_off';
  if (!state.lastIndexedSha) return 'index_missing';
  if (state.status === 'partial') return 'index_partial';
  if (state.status === 'failed' || state.status === 'degraded') return 'index_failed';
  return null;
}

/** Stale only when the repo has an index and it differs from the one the tour used. */
export function isStale(currentSha: string, tourIndexSha: string): boolean {
  return currentSha !== '' && currentSha !== tourIndexSha;
}

// ---- Server-chosen file lists ----

function dedupe<T>(items: T[]): T[] {
  return [...new Set(items)];
}

export function chooseCriticalPaths(ranked: string[], exists: ReadonlySet<string>): string[] {
  return dedupe(ranked.filter((p) => exists.has(p))).slice(0, MAX_CRITICAL_PATHS);
}

export function chooseReadingPath(chains: string[][], exists: ReadonlySet<string>): string[] {
  return dedupe(chains.flat().filter((p) => exists.has(p))).slice(0, MAX_READING_PATH);
}

// ---- LLM output checks ----

export function sanitizeDiagram(src: string | null): string | null {
  if (src === null) return null;
  const d = src.trim();
  if (d === '' || d.length > MAX_DIAGRAM_CHARS) return null;
  if (d.includes('```')) return null;
  if (!/^(flowchart|graph)\b/.test(d)) return null;
  if (d.includes('click ') || d.includes('href') || d.includes('<')) return null;
  return d;
}

export function sanitizeCommands(cmds: string[]): OnboardingRunStep[] {
  const seen = new Set<string>();
  const out: OnboardingRunStep[] = [];
  for (const raw of cmds) {
    const c = raw.trim();
    if (c === '' || /[\r\n]/.test(c) || c.length > MAX_COMMAND_CHARS || seen.has(c)) continue;
    seen.add(c);
    out.push({ command: c });
    if (out.length >= MAX_RUN_STEPS) break;
  }
  return out;
}

/** Every path the model mentioned, so the caller can check existence before grounding. */
export function collectLlmPaths(out: OnboardingLlmOutput): string[] {
  return dedupe([
    ...out.critical_path_reasons.map((r) => r.path.trim()),
    ...out.reading_path_whys.map((r) => r.path.trim()),
    ...out.first_tasks.flatMap((t) => t.files.map((f) => f.trim())),
  ]).filter((p) => p !== '');
}

export interface GroundedSections {
  critical: OnboardingCriticalPath[];
  reading: OnboardingReadingStep[];
  firstTasks: OnboardingFirstTask[];
  dropped: number;
}

/**
 * Keep only what the server can vouch for: reasons/whys attach to the server-chosen
 * paths (first one wins), task files must exist in the clone, a task with no valid file
 * is dropped. The chosen lists themselves are never changed by the model.
 */
export function groundLlmOutput(
  out: OnboardingLlmOutput,
  chosen: { critical: string[]; reading: string[] },
  existing: ReadonlySet<string>,
): GroundedSections {
  let dropped = 0;
  const reasons = new Map<string, string>();
  for (const r of out.critical_path_reasons) {
    const p = r.path.trim();
    if (!chosen.critical.includes(p) || reasons.has(p)) {
      dropped++;
      continue;
    }
    reasons.set(p, r.reason.trim());
  }
  const whys = new Map<string, string>();
  for (const w of out.reading_path_whys) {
    const p = w.path.trim();
    if (!chosen.reading.includes(p) || whys.has(p)) {
      dropped++;
      continue;
    }
    whys.set(p, w.why.trim());
  }

  const firstTasks: OnboardingFirstTask[] = [];
  for (const t of out.first_tasks) {
    const files = dedupe(t.files.map((f) => f.trim()).filter((f) => existing.has(f)));
    const title = t.title.trim();
    dropped += t.files.length - files.length;
    if (files.length === 0 || title === '' || firstTasks.length >= MAX_FIRST_TASKS) {
      dropped++;
      continue;
    }
    firstTasks.push({
      title,
      why: t.why.trim(),
      files: files.slice(0, MAX_TASK_FILES),
      difficulty: t.difficulty,
    });
  }

  return {
    critical: chosen.critical.map((path) => ({ path, reason: reasons.get(path) ?? '' })),
    reading: chosen.reading.map((path) => ({ path, why: whys.get(path) ?? '' })),
    firstTasks,
    dropped,
  };
}

// ---- Skeleton (deterministic) ----

/** Run commands from root files. A key's value matters only for `package.json` (its scripts). */
export function deriveRunCommands(files: Readonly<Record<string, string>>): string[] {
  const out: string[] = [];
  const lock = Object.keys(LOCKFILE_INSTALL).find((n) => n in files);
  if (lock) out.push(LOCKFILE_INSTALL[lock]!);
  if (ENV_EXAMPLE in files) out.push(`cp ${ENV_EXAMPLE} .env`);
  if (COMPOSE_FILES.some((n) => n in files)) out.push('docker compose up -d');

  const pkgRaw = files['package.json'];
  if (pkgRaw) {
    const pm = Object.keys(LOCKFILE_PM).find((n) => n in files);
    const runner = pm ? LOCKFILE_PM[pm]! : 'npm';
    let scripts: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(pkgRaw) as { scripts?: Record<string, unknown> };
      if (parsed && typeof parsed.scripts === 'object' && parsed.scripts) scripts = parsed.scripts;
    } catch {
      /* unparseable manifest: no script commands */
    }
    for (const name of SCRIPT_ORDER) {
      if (name in scripts) out.push(`${runner} run ${name}`);
    }
  }
  return out;
}

export interface SkeletonInput {
  critical: string[];
  reading: string[];
  topLevel: { name: string; kind: 'file' | 'dir' }[];
  manifests: string[];
  files: Readonly<Record<string, string>>;
}

export interface TourSections {
  architecture: { body: string; diagram: string | null };
  critical_paths: { items: OnboardingCriticalPath[] };
  run_steps: { items: OnboardingRunStep[] };
  reading_path: { items: OnboardingReadingStep[] };
  first_tasks: { items: OnboardingFirstTask[] };
}

export function buildSkeletonSections(input: SkeletonInput): TourSections {
  const lines: string[] = [];
  const dirs = input.topLevel.filter((e) => e.kind === 'dir').map((e) => e.name);
  if (dirs.length > 0) {
    lines.push('**Top-level folders**', ...dirs.map((d) => `- \`${d}/\``), '');
  }
  if (input.manifests.length > 0) {
    lines.push('**Detected manifests**', ...input.manifests.map((m) => `- \`${m}\``));
  }
  return {
    architecture: { body: lines.join('\n').trim(), diagram: null },
    critical_paths: { items: input.critical.map((path) => ({ path, reason: '' })) },
    reading_path: { items: input.reading.map((path) => ({ path, why: '' })) },
    run_steps: { items: sanitizeCommands(deriveRunCommands(input.files)) },
    first_tasks: { items: [] },
  };
}

export type NotedSections = {
  architecture: TourSections['architecture'] & { note: string | null };
  critical_paths: TourSections['critical_paths'] & { note: string | null };
  run_steps: TourSections['run_steps'] & { note: string | null };
  reading_path: TourSections['reading_path'] & { note: string | null };
  first_tasks: TourSections['first_tasks'] & { note: string | null };
};

/** A note on every empty section, null on the others (REQ-17). */
export function applyNotes(
  s: TourSections,
  ctx: { mode: OnboardingMode; indexUsable: boolean },
): NotedSections {
  const full = ctx.mode === 'full';
  const listNote = (empty: boolean) =>
    !empty ? null : full ? SECTION_NOTES.noValidItems : ctx.indexUsable ? SECTION_NOTES.noValidItems : SECTION_NOTES.needsIndex;
  return {
    architecture: {
      ...s.architecture,
      note: s.architecture.body.trim() !== '' ? null : full ? SECTION_NOTES.noValidItems : SECTION_NOTES.needsModel,
    },
    critical_paths: { ...s.critical_paths, note: listNote(s.critical_paths.items.length === 0) },
    run_steps: {
      ...s.run_steps,
      note:
        s.run_steps.items.length > 0
          ? null
          : full
            ? SECTION_NOTES.noValidItems
            : SECTION_NOTES.noManifests,
    },
    reading_path: { ...s.reading_path, note: listNote(s.reading_path.items.length === 0) },
    first_tasks: {
      ...s.first_tasks,
      note:
        s.first_tasks.items.length > 0
          ? null
          : full
            ? SECTION_NOTES.noValidItems
            : SECTION_NOTES.needsModel,
    },
  };
}

// ---- Prompt ----

export interface TourPromptInput {
  repoMap: string;
  critical: string[];
  reading: string[];
  topLevel: string[];
  excerpts: { path: string; text: string }[];
}

function tourBlocks(template: string, input: TourPromptInput) {
  const excerpts = input.excerpts.slice(0, MAX_EXCERPTS);
  const lists = [
    'CRITICAL_FILES:',
    ...input.critical.map((p) => `- ${p}`),
    '',
    'READING_FILES:',
    ...input.reading.map((p) => `- ${p}`),
  ].join('\n');
  return {
    system: `${template}\n\n${INJECTION_GUARD}`,
    blocks: [
      { name: 'repo_file' as const, source: 'repo.clone' as const, block: wrapUntrusted('file-lists', lists) },
      { name: 'repo_file' as const, source: 'repo.clone' as const, block: wrapUntrusted('top-level', input.topLevel.join('\n')) },
      { name: 'repo_map' as const, source: 'repo_intel.repo_map' as const, block: wrapUntrusted('repo-map', input.repoMap) },
      ...excerpts.map((e, i) => ({
        name: 'repo_file' as const,
        source: 'repo.clone' as const,
        block: wrapUntrusted(`file-${i + 1}`, `File: ${e.path}\n${e.text}`),
      })),
    ],
  };
}

export function buildTourMessages(template: string, input: TourPromptInput): ChatMessage[] {
  const { system, blocks } = tourBlocks(template, input);
  return [
    { role: 'system', content: system },
    { role: 'user', content: blocks.map((b) => b.block).join('\n\n') },
  ];
}

/** Content-free description of that prompt, for logging. */
export function describeTourSections(
  template: string,
  input: TourPromptInput,
  countTokens?: CountTokens,
): PromptSectionMeta[] {
  const { system, blocks } = tourBlocks(template, input);
  const opts = countTokens ? { countTokens } : {};
  return [
    // No onboarding source in the closed union (reviewer-core is out of this track): reuse the closest trusted one.
    describeSection('system', 'prompts.conventions+engine.injection_guard', 'trusted', system, opts),
    ...blocks.map((b) => describeSection(b.name, b.source, 'untrusted', b.block, opts)),
  ];
}

export function classifyLlmError(
  err: unknown,
): 'llm_not_configured' | 'llm_invalid_output' | 'llm_failed' {
  if (err instanceof ConfigError) return 'llm_not_configured';
  const message = err instanceof Error ? err.message : String(err);
  if (/schema validation/i.test(message)) return 'llm_invalid_output';
  return 'llm_failed';
}

/** Longest prefix of `text` that fits `maxTokens` (binary search on the character prefix). */
export function truncateToTokens(
  text: string,
  maxTokens: number,
  count: (t: string) => number,
): string {
  if (count(text) <= maxTokens) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (count(text.slice(0, mid)) <= maxTokens) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo);
}
