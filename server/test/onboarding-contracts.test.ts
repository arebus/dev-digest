import { describe, expect, it } from 'vitest';
import {
  OnboardingStatusReason,
  OnboardingTour,
  OnboardingTourResponse,
} from '@devdigest/shared';

const note = null;

function tour(overrides: Record<string, unknown> = {}) {
  return {
    mode: 'full',
    status_reasons: [],
    generated_at: '2026-12-03T10:00:00.000Z',
    commit_sha: 'abc123',
    index_sha: 'def456',
    files_indexed: 42,
    model: { provider: 'openai', model: 'gpt-4o' },
    architecture: { body: '# Arch', diagram: 'graph TD; A-->B', note },
    critical_paths: { items: [{ path: 'src/a.ts', reason: 'entry' }], note },
    run_steps: { items: [{ command: 'pnpm dev' }], note },
    reading_path: { items: [{ path: 'src/a.ts', why: '' }], note },
    first_tasks: {
      items: [{ title: 'Fix typo', why: 'easy', files: ['README.md'], difficulty: 'easy' }],
      note,
    },
    ...overrides,
  };
}

const readiness = {
  cloned: true,
  index_status: 'full',
  files_indexed: 42,
  index_sha: 'def456',
  stale: false,
  model: { provider: 'openai', model: 'gpt-4o' },
};

describe('onboarding tour contracts', () => {
  it('parses a full tour', () => {
    expect(OnboardingTour.safeParse(tour()).success).toBe(true);
  });

  it('parses a skeleton tour with no model and no index', () => {
    const skeleton = tour({
      mode: 'skeleton',
      status_reasons: ['index_missing', 'llm_not_configured'],
      model: null,
      index_sha: '',
      files_indexed: 0,
    });
    expect(OnboardingTour.safeParse(skeleton).success).toBe(true);
  });

  it.each([0, 4])('rejects a first task with %i files', (n) => {
    const files = Array.from({ length: n }, (_, i) => `f${i}.ts`);
    const bad = tour({
      first_tasks: {
        items: [{ title: 't', why: 'w', files, difficulty: 'easy' }],
        note,
      },
    });
    expect(OnboardingTour.safeParse(bad).success).toBe(false);
  });

  it('rejects 9 critical paths', () => {
    const items = Array.from({ length: 9 }, (_, i) => ({ path: `p${i}`, reason: '' }));
    expect(OnboardingTour.safeParse(tour({ critical_paths: { items, note } })).success).toBe(false);
  });

  it('rejects an unknown status reason', () => {
    expect(OnboardingStatusReason.safeParse('nope').success).toBe(false);
    expect(OnboardingTour.safeParse(tour({ status_reasons: ['nope'] })).success).toBe(false);
  });

  it('parses a response with tour: null', () => {
    expect(OnboardingTourResponse.safeParse({ tour: null, readiness }).success).toBe(true);
  });

  it('requires readiness.model', () => {
    const { model: _model, ...noModel } = readiness;
    expect(OnboardingTourResponse.safeParse({ tour: null, readiness: noModel }).success).toBe(false);
  });
});
