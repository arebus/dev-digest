import type { Finding, Review } from '@devdigest/shared';
import { SUMMARY_MAX_FINDINGS } from './constants.js';

const SEVERITY_ORDER: Record<Finding['severity'], number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };

export function topFindings(findings: Finding[]): Finding[] {
  return [...findings]
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
    .slice(0, SUMMARY_MAX_FINDINGS);
}

export function formatSummary(review: Review, findings: Finding[], prTitle: string): string {
  const lines = [
    `*${prTitle}* — verdict: \`${review.verdict}\`, score ${review.score}`,
    ...topFindings(findings).map((f) => `• [${f.severity}] ${f.title} (${f.file}:${f.line})`),
  ];
  if (findings.length > SUMMARY_MAX_FINDINGS) {
    lines.push(`…and ${findings.length - SUMMARY_MAX_FINDINGS} more`);
  }
  return lines.join('\n');
}
