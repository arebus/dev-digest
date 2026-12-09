import { randomUUID } from 'node:crypto';

export type Severity = 'critical' | 'major' | 'minor' | 'info';

export interface FindingLike {
  severity: Severity;
  file: string;
}

export interface RunSummary {
  id: string;
  generatedAt: string;
  total: number;
  bySeverity: Record<Severity, number>;
  filesTouched: number;
  headline: string;
}

const ORDER: Severity[] = ['critical', 'major', 'minor', 'info'];

export function summarizeRun(findings: FindingLike[]): RunSummary {
  const bySeverity: Record<Severity, number> = { critical: 0, major: 0, minor: 0, info: 0 };
  for (const f of findings) bySeverity[f.severity] += 1;
  const worst = ORDER.find((s) => bySeverity[s] > 0);
  return {
    id: randomUUID(),
    generatedAt: new Date().toISOString(),
    total: findings.length,
    bySeverity,
    filesTouched: new Set(findings.map((f) => f.file)).size,
    headline: worst ? `${findings.length} findings, worst: ${worst}` : 'No findings',
  };
}

export function formatAge(iso: string, now: number = Date.now()): string {
  const diff = Math.max(0, now - Date.parse(iso));
  const min = Math.floor(diff / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export function isStale(iso: string, maxAgeHours = 24): boolean {
  return Date.now() - Date.parse(iso) > maxAgeHours * 3_600_000;
}
