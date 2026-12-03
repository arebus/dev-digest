/** Pure projections of API data into the trimmed shapes the model receives. */
import type { Agent, ConventionCandidate, FindingRecord, Severity } from '@devdigest/shared';

const SEVERITY_RANK: Record<Severity, number> = { CRITICAL: 0, WARNING: 1, SUGGESTION: 2 };

/**
 * Size budget for the serialized findings of one response (~8k tokens), so that
 * `detailed` with a high `limit` stays under the client's 10k warning.
 */
export const MAX_FINDINGS_CHARS = 32_000;

export function projectAgents(agents: Agent[], includeDisabled: boolean) {
  return agents
    .filter((a) => includeDisabled || a.enabled)
    .map(({ id, name, description, model, enabled }) => ({
      id,
      name,
      description,
      model,
      enabled,
    }));
}

const lineRange = (start: number, end: number) => (end > start ? `${start}-${end}` : `${start}`);

/**
 * Drops dismissed and below-threshold findings, sorts CRITICAL first and then by
 * confidence, and cuts at `limit` or the size budget (at least one is kept).
 */
export function selectFindings(
  findings: FindingRecord[],
  options: { minSeverity: Severity; limit: number; detailed: boolean },
) {
  const matching = findings
    .filter((f) => !f.dismissed_at)
    .filter((f) => SEVERITY_RANK[f.severity] <= SEVERITY_RANK[options.minSeverity])
    .sort(
      (a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || b.confidence - a.confidence,
    );

  const projected = matching.slice(0, options.limit).map((f) => ({
    severity: f.severity,
    title: f.title,
    file: f.file,
    lines: lineRange(f.start_line, f.end_line),
    category: f.category,
    ...(options.detailed ? { rationale: f.rationale, suggestion: f.suggestion ?? null } : {}),
  }));

  const kept: typeof projected = [];
  let size = 0;
  for (const finding of projected) {
    size += JSON.stringify(finding).length;
    if (kept.length > 0 && size > MAX_FINDINGS_CHARS) break;
    kept.push(finding);
  }

  return { findings: kept, total: matching.length, truncated: kept.length < matching.length };
}

/** Accepted (unless pending ones are asked for), most confident first. */
export function selectConventions(
  candidates: ConventionCandidate[],
  options: { includePending: boolean; limit: number },
) {
  const matching = candidates
    .filter((c) => options.includePending || c.accepted)
    .sort((a, b) => b.confidence - a.confidence);
  const conventions = matching
    .slice(0, options.limit)
    .map(({ rule, evidence_path, confidence }) => ({ rule, evidence_path, confidence }));
  return { conventions, total: matching.length, truncated: conventions.length < matching.length };
}

/** Whole seconds since an ISO timestamp; 0 when it is unknown. */
export function elapsedSeconds(since: string | null, now: number): number {
  const started = since ? Date.parse(since) : NaN;
  return Number.isNaN(started) ? 0 : Math.max(0, Math.round((now - started) / 1000));
}
