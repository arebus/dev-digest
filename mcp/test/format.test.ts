import { describe, expect, it } from 'vitest';
import { elapsedSeconds, MAX_FINDINGS_CHARS, selectFindings } from '../src/format.js';
import { finding } from './fixtures.js';

const options = { minSeverity: 'SUGGESTION', limit: 20, detailed: false } as const;

describe('selectFindings', () => {
  const findings = [
    finding({ title: 'suggestion', severity: 'SUGGESTION', confidence: 1 }),
    finding({ title: 'warning-low', confidence: 0.2 }),
    finding({ title: 'critical', severity: 'CRITICAL', start_line: 3, end_line: 3 }),
    finding({ title: 'warning-high', confidence: 0.9 }),
    finding({ title: 'dismissed', severity: 'CRITICAL', dismissed_at: '2026-01-01' }),
  ];

  it('sorts by severity then confidence and drops dismissed', () => {
    const result = selectFindings(findings, options);
    expect(result.findings.map((f) => f.title)).toEqual([
      'critical',
      'warning-high',
      'warning-low',
      'suggestion',
    ]);
    expect(result).toMatchObject({ total: 4, truncated: false });
    expect(result.findings[0]).toEqual({
      severity: 'CRITICAL',
      title: 'critical',
      file: 'src/a.ts',
      lines: '3',
      category: 'bug',
    });
  });

  it('applies min_severity and limit, and adds text only when detailed', () => {
    const result = selectFindings(findings, { minSeverity: 'WARNING', limit: 2, detailed: true });
    expect(result).toMatchObject({ total: 3, truncated: true });
    expect(result.findings).toHaveLength(2);
    expect(result.findings[1]).toMatchObject({
      lines: '12-18',
      rationale: 'because',
      suggestion: 'do this',
    });
  });

  it('stays within the size budget even with long texts', () => {
    const long = Array.from({ length: 50 }, () => finding({ rationale: 'x'.repeat(2000) }));
    const result = selectFindings(long, { ...options, limit: 50, detailed: true });
    expect(JSON.stringify(result.findings).length).toBeLessThan(MAX_FINDINGS_CHARS + 100);
    expect(result).toMatchObject({ total: 50, truncated: true });
  });

  it('always keeps at least one finding', () => {
    const huge = [finding({ rationale: 'x'.repeat(MAX_FINDINGS_CHARS * 2) })];
    expect(selectFindings(huge, { ...options, detailed: true }).findings).toHaveLength(1);
  });
});

describe('elapsedSeconds', () => {
  it('rounds, never goes negative and tolerates a missing start', () => {
    const start = '2026-01-01T00:00:00.000Z';
    expect(elapsedSeconds(start, Date.parse(start) + 12_400)).toBe(12);
    expect(elapsedSeconds(start, Date.parse(start) - 5000)).toBe(0);
    expect(elapsedSeconds(null, 0)).toBe(0);
  });
});
