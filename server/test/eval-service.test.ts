import { describe, it, expect, vi } from 'vitest';
import { EvalService } from '../src/modules/eval/service.js';
import type { EvalRepository } from '../src/modules/eval/repository.js';
import type { EvalRunExecutor } from '../src/modules/eval/run-executor.js';
import type { FindingPreviewSource } from '../src/modules/eval/types.js';

const PATCH = '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,';

function source(over: Partial<FindingPreviewSource> = {}, finding: Partial<FindingPreviewSource['finding']> = {}): FindingPreviewSource {
  return {
    finding: {
      id: 'f1', title: 'T', file: 'src/config.ts', startLine: 11, endLine: 11, severity: 'CRITICAL', category: 'security',
      acceptedAt: new Date(0), dismissedAt: null, reviewAgentId: 'a1', ...finding,
    },
    pull: { id: 'p1', title: 'PR', body: null },
    files: [{ path: 'src/config.ts', patch: PATCH }],
    agent: { id: 'a1', name: 'Agent' },
    existingCaseId: null,
    existingNames: [],
    ...over,
  };
}

const svc = (src: FindingPreviewSource | undefined) =>
  new EvalService(
    { loadFindingPreview: async () => src } as unknown as EvalRepository,
    {} as never,
    {} as unknown as EvalRunExecutor,
    () => new Date(0),
  );
const code = async (p: Promise<unknown>) => ((await p.catch((e) => e)) as { code?: string }).code;

describe('EvalService.preview guard order', () => {
  it('404 for an unknown finding', async () => {
    // No source row → not_found.
    expect(await code(svc(undefined).preview('ws', 'f1', 'pr'))).toBe('not_found');
  });

  it('checks acted-on before agent, existing case and patch', async () => {
    // A finding that is untouched AND has no agent reports the acted-on problem first.
    const s = source({ agent: null, existingCaseId: 'c1' }, { acceptedAt: null, reviewAgentId: null });
    expect(await code(svc(s).preview('ws', 'f1', 'pr'))).toBe('finding_not_acted_on');
  });

  it('checks agent before existing case', async () => {
    // No agent wins over an existing case.
    expect(await code(svc(source({ agent: null, existingCaseId: 'c1' }, { reviewAgentId: null })).preview('ws', 'f1', 'pr'))).toBe('finding_has_no_agent');
  });

  it('checks existing case before patch', async () => {
    // 409 even when the patch is missing too.
    expect(await code(svc(source({ existingCaseId: 'c1', files: [] })).preview('ws', 'f1', 'pr'))).toBe('eval_case_exists');
  });

  it('reports a missing patch last', async () => {
    // Everything else fine, no patch for the file.
    expect(await code(svc(source({ files: [{ path: 'src/config.ts', patch: null }] })).preview('ws', 'f1', 'pr'))).toBe('finding_file_has_no_patch');
  });
});

describe('EvalService.promote', () => {
  const P1 = 'prompt from the run';
  const runRow = (status: string) => ({ agentId: 'a1', status, agentVersion: 4, systemPrompt: P1 });
  const build = (run: unknown, result: unknown) => {
    const update = vi.fn(async () => result);
    const service = new EvalService(
      { getRunForPromote: async () => run } as unknown as EvalRepository,
      { updateSystemPromptIfVersion: update } as never,
      {} as unknown as EvalRunExecutor,
      () => new Date(0),
    );
    return { service, update };
  };
  const err = async (p: Promise<unknown>) => (await p.catch((e) => e)) as { code?: string; details?: unknown };

  it.each(['running', 'cancelled', 'failed'])('rejects a %s run with run_not_promotable', async (status) => {
    const { service, update } = build(runRow(status), { kind: 'updated', before: 1, after: 2 });
    // A non-finished run is a 422 and the agents repository is never touched.
    expect((await err(service.promote('ws', 'r1', 1))).code).toBe('run_not_promotable');
    expect(update).not.toHaveBeenCalled();
  });

  it('404s for a missing run', async () => {
    const { service, update } = build(undefined, { kind: 'updated', before: 1, after: 2 });
    // Unknown run, other workspace or deleted agent all surface as no row.
    expect((await err(service.promote('ws', 'r1', 1))).code).toBe('not_found');
    expect(update).not.toHaveBeenCalled();
  });

  it('passes the snapshot prompt and maps updated to the result', async () => {
    const { service, update } = build(runRow('partial'), { kind: 'updated', before: 5, after: 6 });
    const res = await service.promote('ws', 'r1', 5);
    // Prompt comes from the stored snapshot; restored_from is the run's agent version.
    expect(update).toHaveBeenCalledWith('ws', 'a1', 5, P1);
    expect(res).toEqual({ agent_id: 'a1', agent_version_before: 5, agent_version_after: 6, restored_from_version: 4 });
  });

  it('maps agent_changed, already_current and not_found', async () => {
    const changed = await err(build(runRow('succeeded'), { kind: 'agent_changed', currentVersion: 9 }).service.promote('ws', 'r1', 5));
    // 409 agent_changed carries the current version.
    expect(changed.code).toBe('agent_changed');
    expect(changed.details).toEqual({ current_version: 9 });
    // 409 already_current.
    expect((await err(build(runRow('succeeded'), { kind: 'already_current' }).service.promote('ws', 'r1', 5))).code).toBe('already_current');
    // Agent gone between the two reads: 404.
    expect((await err(build(runRow('succeeded'), { kind: 'not_found' }).service.promote('ws', 'r1', 5))).code).toBe('not_found');
  });
});
