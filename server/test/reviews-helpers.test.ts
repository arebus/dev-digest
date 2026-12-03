import { describe, it, expect } from 'vitest';
import { pickRunnable, taskLine } from '../src/modules/reviews/helpers.js';

/**
 * Unit coverage for the review task-line. The key invariant: our trusted
 * instruction always tells the model to review the whole diff and never
 * withhold a security/correctness finding — no matter what the PR text claims.
 */

describe('taskLine', () => {
  const pull = { number: 3, title: 'test: vulnerable fixture', author: 'burnjohn' } as never;

  it('names the PR being reviewed', () => {
    const line = taskLine(pull);
    expect(line).toContain('#3');
    expect(line).toContain('test: vulnerable fixture');
  });

  it('keeps the non-negotiable "never withhold security" rule', () => {
    const line = taskLine(pull);
    expect(line).toMatch(/never .*withhold .*(or downgrade )?.*security/i);
    expect(line).toMatch(/review the entire diff/i);
  });
});

describe('pickRunnable', () => {
  const targets = [{ id: 'a' }, { id: 'b' }];

  it('starts every agent when nothing is running', () => {
    expect(pickRunnable(targets, [])).toEqual([
      { agent: { id: 'a' }, runningRunId: null },
      { agent: { id: 'b' }, runningRunId: null },
    ]);
  });

  it('keeps the in-flight run of an agent and starts the rest, in target order', () => {
    const picked = pickRunnable(targets, [{ run_id: 'r-b', agent_id: 'b' }]);
    expect(picked.map((p) => [p.agent.id, p.runningRunId])).toEqual([
      ['a', null],
      ['b', 'r-b'],
    ]);
  });

  it('ignores runs of other or deleted agents', () => {
    const picked = pickRunnable(targets, [
      { run_id: 'r-x', agent_id: 'x' },
      { run_id: 'r-null', agent_id: null },
    ]);
    expect(picked.every((p) => p.runningRunId === null)).toBe(true);
  });
});
