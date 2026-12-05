import { describe, it, expect, beforeEach } from 'vitest';
import type { BlastRadius, PrBrief, PrIntentRecord } from '@devdigest/shared';
import type { Container } from '../src/platform/container.js';
import { AppError, ConfigError, ExternalServiceError, NotFoundError } from '../src/platform/errors.js';
import { BriefService } from '../src/modules/brief/service.js';
import type { BriefStore } from '../src/modules/brief/types.js';
import { BRIEF_SCHEMA_NAME } from '../src/modules/brief/constants.js';

const WS = 'ws-1';
const PR = 'pr-1';
const SENTINEL = 'SENTINEL_PATCH_7f3a';
const DESC_SECRET = 'DESCRIPTION-BODY-SENTINEL';
const PATCH = `@@ -10,3 +10,4 @@\n a\n+${SENTINEL}\n c\n d`;

const EXTRACTION = {
  summary: 'Adds a limiter.',
  risks: [
    { kind: 'security', title: 'Bypass', explanation: 'x', severity: 'high', file_refs: ['src/a.ts', 'ghost.ts'] },
    { kind: 'other', title: 'Ghost only', explanation: 'x', severity: 'low', file_refs: ['ghost.ts'] },
  ],
  review_focus: [
    { file: 'src/a.ts', line: 999, reason: 'read first' },
    { file: 'ghost.ts', line: 1, reason: 'invalid' },
  ],
};

const intent = (stale = false): PrIntentRecord =>
  ({
    pr_id: PR,
    intent: 'Rate limit',
    in_scope: ['limiter'],
    out_of_scope: [],
    confidence: 'stated',
    acceptance_criteria: [],
    risks: [],
    sources: [],
    head_sha: 'h',
    stale,
    provider: null,
    model: null,
    tokens_in: null,
    tokens_out: null,
    cost_usd: null,
    computed_at: 'x',
  }) as PrIntentRecord;

const BLAST: BlastRadius = {
  changed_symbols: [{ name: 'f', file: 'src/a.ts', kind: 'function' }],
  downstream: [],
  summary: 'one symbol',
};

describe('BriefService', () => {
  let stored: PrBrief | null;
  let saves: number;
  let pullRow: Record<string, unknown> | undefined;
  let storedFiles: Record<string, unknown>[];
  let settingsRows: { key: string; value: unknown }[];
  let llmCalls: { model: string; messages: { role: string; content: string }[]; schema: unknown; schemaName: string }[];
  let llmIds: string[];
  let llmImpl: () => Promise<unknown>;
  let llmFactory: (id: string) => Promise<unknown>;
  let githubImpl: () => Promise<unknown>;
  let githubCalls: number;
  let intentGet: () => Promise<PrIntentRecord | null>;
  let intentEnsureCalls: number;
  let blastImpl: () => Promise<BlastRadius>;
  let attached: () => Promise<{ cloneOk: boolean; docs: { path: string; text: string | null }[] }>;
  let promptMode: string;

  const store: BriefStore = {
    find: async () => stored,
    save: async (_id, b) => {
      saves++;
      stored = b;
    },
  };

  const detail = (over: Record<string, unknown> = {}) => ({
    title: 'Live title',
    body: DESC_SECRET,
    files: [{ path: 'src/a.ts', additions: 1, deletions: 0, patch: PATCH, status: 'modified' }],
    linked_issue: { number: 1, title: 'Issue title', body: 'Issue body', state: 'open' },
    ...over,
  });

  const container = (): Container =>
    ({
      reviewRepo: {
        getPull: async (ws: string) => (ws === WS ? pullRow : undefined),
        getRepo: async () => ({ id: 'repo-1', owner: 'o', name: 'r', clonePath: '/clone' }),
        getPrFiles: async () => storedFiles,
      },
      db: { select: () => ({ from: () => ({ where: async () => settingsRows }) }) },
      llm: async (id: string) => {
        llmIds.push(id);
        return llmFactory(id);
      },
      github: async () => {
        githubCalls++;
        return { getPullRequest: async () => githubImpl() };
      },
      prIntent: {
        get: async () => intentGet(),
        ensure: async () => {
          intentEnsureCalls++;
          throw new Error('ensure must not be called');
        },
      },
      blast: { getForPull: async () => blastImpl() },
      contextDocs: { attachedForRepo: async () => attached() },
      config: { promptLog: promptMode },
      secrets: { get: async () => undefined },
      tokenizer: { count: (s: string) => s.length },
    }) as unknown as Container;

  const logger = () => {
    const lines: { obj: Record<string, unknown>; msg: string }[] = [];
    const l = {
      info: (obj: Record<string, unknown>, msg: string) => lines.push({ obj, msg }),
      warn: () => {},
      error: () => {},
      debug: () => {},
    };
    return { l, lines };
  };

  beforeEach(() => {
    stored = null;
    saves = 0;
    pullRow = { id: PR, repoId: 'repo-1', number: 7, title: 'Stored title', body: 'Stored body', headSha: 'head1', status: 'open' };
    storedFiles = [{ path: 'src/a.ts', additions: 3, deletions: 1, patch: PATCH }];
    settingsRows = [];
    llmCalls = [];
    llmIds = [];
    githubCalls = 0;
    intentEnsureCalls = 0;
    promptMode = 'summary';
    llmImpl = async () => ({
      data: EXTRACTION,
      model: 'm',
      tokensIn: 100,
      tokensOut: 20,
      costUsd: 0.01,
      raw: '',
      attempts: 1,
    });
    llmFactory = async () => ({
      completeStructured: async (req: (typeof llmCalls)[number]) => {
        llmCalls.push(req);
        return llmImpl();
      },
    });
    githubImpl = async () => detail();
    intentGet = async () => intent();
    blastImpl = async () => BLAST;
    attached = async () => ({ cloneOk: true, docs: [{ path: 'docs/spec.md', text: 'SPEC TEXT' }] });
  });

  const svc = () => new BriefService(container(), store);
  const userMsg = () => llmCalls[0]!.messages.find((m) => m.role === 'user')!.content;

  describe('get', () => {
    it('returns null brief, stale false and the current head; never calls a model or GitHub', async () => {
      llmFactory = async () => {
        throw new Error('no llm on GET');
      };
      githubImpl = async () => {
        throw new Error('no github on GET');
      };
      expect(await svc().get(WS, PR)).toEqual({ brief: null, stale: false, current_head_sha: 'head1' });
      expect(llmIds).toHaveLength(0);
      expect(githubCalls).toBe(0);
    });

    it('reports stale exactly when the head differs', async () => {
      await svc().generate(WS, PR);
      expect((await svc().get(WS, PR)).stale).toBe(false);
      (pullRow as { headSha: string }).headSha = 'head2';
      const res = await svc().get(WS, PR);
      expect(res.stale).toBe(true);
      expect(res.current_head_sha).toBe('head2');
    });

    it('404 for an unknown or foreign PR', async () => {
      await expect(svc().get('other-ws', PR)).rejects.toBeInstanceOf(NotFoundError);
      await expect(svc().generate('other-ws', PR)).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('generate', () => {
    it('makes exactly one structured call, never sends patch text, and stores the grounded brief', async () => {
      const res = await svc().generate(WS, PR);
      expect(llmCalls).toHaveLength(1);
      expect(llmCalls[0]!.schemaName).toBe(BRIEF_SCHEMA_NAME);
      expect(JSON.stringify(llmCalls[0]!.messages)).not.toContain(SENTINEL);
      expect(res.stale).toBe(false);
      expect(res.current_head_sha).toBe('head1');
      const b = res.brief!;
      expect(b.head_sha).toBe('head1');
      expect(b.risks.risks).toHaveLength(1);
      expect(b.risks.risks[0]!.file_refs).toEqual(['src/a.ts']);
      // line 999 snaps to the first added line of the patch
      expect(b.review_focus).toEqual([{ file: 'src/a.ts', line: 11, reason: 'read first' }]);
      expect(b).toMatchObject({ provider: 'openai', tokens_in: 100, tokens_out: 20, cost_usd: 0.01 });
      expect(b.intent?.intent).toBe('Rate limit');
      expect(b.blast?.summary).toBe('one symbol');
      expect(saves).toBe(1);
      expect(stored).toEqual(b);
    });

    it('sends the live PR title, description, linked issue, specs and file status', async () => {
      await svc().generate(WS, PR);
      const u = userMsg();
      expect(u).toContain('Live title');
      expect(u).toContain(DESC_SECRET);
      expect(u).toContain('Issue title');
      expect(u).toContain('SPEC TEXT');
      expect(u).toContain('src/a.ts · core · +1 −0 · modified');
    });

    it('uses the risk_brief override when set and the registry default otherwise', async () => {
      await svc().generate(WS, PR);
      expect(llmIds[0]).toBe('openai');
      expect(llmCalls[0]!.model).toBe('gpt-4.1');

      llmCalls = [];
      llmIds = [];
      settingsRows = [{ key: 'feature_models', value: { risk_brief: { provider: 'anthropic', model: 'claude-x' } } }];
      await svc().generate(WS, PR);
      expect(llmIds[0]).toBe('anthropic');
      expect(llmCalls[0]!.model).toBe('claude-x');
    });

    it('generates for a closed or merged PR', async () => {
      for (const status of ['closed', 'merged']) {
        (pullRow as { status: string }).status = status;
        expect((await svc().generate(WS, PR)).brief).not.toBeNull();
      }
    });

    it('records a missing intent without calling ensure, and an outdated intent', async () => {
      intentGet = async () => null;
      let res = await svc().generate(WS, PR);
      expect(res.brief!.missing_inputs).toContainEqual({ input: 'intent', status: 'missing', reason: null });
      expect(res.brief!.intent).toBeUndefined();
      expect(intentEnsureCalls).toBe(0);

      intentGet = async () => intent(true);
      res = await svc().generate(WS, PR);
      expect(res.brief!.missing_inputs).toContainEqual({ input: 'intent', status: 'outdated', reason: null });
      expect(intentEnsureCalls).toBe(0);
    });

    it('records a degraded blast radius with its reason and a failing one as missing', async () => {
      blastImpl = async () => ({ ...BLAST, degraded: true, reason: 'index_partial' });
      let res = await svc().generate(WS, PR);
      expect(res.brief!.missing_inputs).toContainEqual({ input: 'blast', status: 'degraded', reason: 'index_partial' });

      blastImpl = async () => {
        throw new Error('boom');
      };
      res = await svc().generate(WS, PR);
      expect(res.brief!.missing_inputs).toContainEqual({ input: 'blast', status: 'missing', reason: null });
      expect(res.brief!.blast).toBeUndefined();
    });

    it('records no description, no linked issue, no specs and no clone as missing', async () => {
      githubImpl = async () => detail({ body: null, linked_issue: null });
      attached = async () => ({ cloneOk: false, docs: [] });
      const res = await svc().generate(WS, PR);
      expect(res.brief!.missing_inputs).toEqual(
        expect.arrayContaining([
          { input: 'description', status: 'missing', reason: null },
          { input: 'linked_issue', status: 'missing', reason: null },
          { input: 'specs', status: 'missing', reason: null },
          { input: 'clone', status: 'missing', reason: null },
        ]),
      );
    });

    it('falls back to stored PR data when GitHub fails: issue missing, status unknown', async () => {
      githubImpl = async () => {
        throw new Error('github down');
      };
      const res = await svc().generate(WS, PR);
      expect(res.brief).not.toBeNull();
      expect(res.brief!.missing_inputs).toContainEqual({
        input: 'linked_issue',
        status: 'missing',
        reason: 'github_unavailable',
      });
      const u = userMsg();
      expect(u).toContain('Stored title');
      expect(u).toContain('src/a.ts · core · +3 −1 · unknown');
    });

    it('409 brief_model_unavailable without a model call; the stored brief is untouched', async () => {
      stored = { summary: 'old' } as PrBrief;
      llmFactory = async () => {
        throw new ConfigError('OPENAI_API_KEY is not configured');
      };
      const err = await svc().generate(WS, PR).catch((e) => e);
      expect(err).toBeInstanceOf(AppError);
      expect(err).toMatchObject({ code: 'brief_model_unavailable', statusCode: 409 });
      expect(llmCalls).toHaveLength(0);
      expect(saves).toBe(0);
      expect(stored).toEqual({ summary: 'old' });
    });

    it('a failing model call is a 502 and the stored brief stays', async () => {
      stored = { summary: 'old' } as PrBrief;
      llmImpl = async () => {
        throw new Error('schema validation failed');
      };
      const err = await svc().generate(WS, PR).catch((e) => e);
      expect(err).toBeInstanceOf(ExternalServiceError);
      expect(err.statusCode).toBe(502);
      expect(saves).toBe(0);
      expect(stored).toEqual({ summary: 'old' });
    });

    it('single-flight: concurrent requests share one generation and one model call', async () => {
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      const base = llmImpl;
      llmImpl = async () => {
        await gate;
        return base();
      };
      const s = svc();
      const a = s.generate(WS, PR);
      const b = s.generate(WS, PR);
      await new Promise((r) => setTimeout(r, 20));
      release();
      const [ra, rb] = await Promise.all([a, b]);
      expect(llmCalls).toHaveLength(1);
      expect(ra).toBe(rb);
      // released afterwards
      await s.generate(WS, PR);
      expect(llmCalls).toHaveLength(2);
    });

    it('logs `brief generated` with the accounting fields and no input text', async () => {
      const { l, lines } = logger();
      await svc().generate(WS, PR, l);
      const line = lines.find((x) => x.msg === 'brief generated')!;
      expect(line.obj).toMatchObject({
        prId: PR,
        provider: 'openai',
        model: 'm',
        headSha: 'head1',
        tokensIn: 100,
        tokensOut: 20,
        costUsd: 0.01,
      });
      expect(line.obj.inputChars).toBeGreaterThan(0);
      expect(Array.isArray(line.obj.missing)).toBe(true);
      expect(JSON.stringify(lines)).not.toContain(DESC_SECRET);
      expect(JSON.stringify(lines)).not.toContain('SPEC TEXT');
    });
  });
});
