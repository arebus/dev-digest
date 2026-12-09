import { describe, it, expect } from 'vitest';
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
