import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { OnboardingTour } from '@devdigest/shared';
import type { Container } from '../src/platform/container.js';
import { ConfigError, NotFoundError } from '../src/platform/errors.js';
import { MockGitClient, MockLLMProvider } from '../src/adapters/mocks.js';
import { OnboardingService } from '../src/modules/onboarding/service.js';
import type { OnboardingStore } from '../src/modules/onboarding/repository.js';
import { SCHEMA_NAME } from '../src/modules/onboarding/constants.js';

const WS = 'ws-1';
const REPO = 'repo-1';
const README_SECRET = 'README-BODY-SENTINEL-TEXT';

const GOOD = {
  architecture_markdown: 'The app has a server.',
  diagram: 'flowchart LR\n A-->B',
  critical_path_reasons: [
    { path: 'src/a.ts', reason: 'entry point' },
    { path: 'src/other.ts', reason: 'not chosen' },
  ],
  reading_path_whys: [{ path: 'src/b.ts', why: 'wiring' }],
  run_commands: ['pnpm install', 'a\nb'],
  first_tasks: [
    { title: 'Fix a', why: 'small', files: ['src/a.ts', 'src/ghost.ts'], difficulty: 'easy' },
    { title: 'Ghost', why: 'none', files: ['src/ghost.ts'], difficulty: 'medium' },
  ],
};

type IndexOver = Partial<{ status: string; lastIndexedSha: string; filesIndexed: number }>;

describe('OnboardingService', () => {
  let base: string;
  let clone: string;
  let stored: OnboardingTour | null;
  let saves: number;
  let indexState: IndexOver;
  let flagOn: boolean;
  let ranked: string[];
  let chains: string[][];
  let settingsRows: { key: string; value: unknown }[];
  let llmImpl: (req: unknown) => Promise<unknown>;
  let llmCalls: unknown[];
  let llmFactory: () => Promise<unknown>;
  let repoRow: { id: string; owner: string; name: string; clonePath: string | null };
  let promptLines: { obj: Record<string, unknown> }[];
  let promptMode: string;

  const store: OnboardingStore = {
    find: async () => stored,
    saveRespectingFull: async (_id, tour) => {
      saves++;
      if (stored?.mode === 'full' && tour.mode === 'skeleton') return { stored, replaced: false };
      stored = tour;
      return { stored: tour, replaced: true };
    },
  };

  const container = (): Container =>
    ({
      reposRepo: { getById: async (_w: string, id: string) => (id === REPO ? repoRow : undefined) },
      repoIntel: {
        getIndexState: async () => ({ status: 'full', lastIndexedSha: 'idx1', filesIndexed: 7, ...indexState }),
        getTopFilesByRank: async () => ranked,
        getCriticalPaths: async () => chains,
        getRepoMap: async () => ({ text: 'REPO-MAP' }),
      },
      git: new MockGitClient({ head: 'commit1' }),
      llm: async () => llmFactory(),
      tokenizer: { count: (s: string) => Math.ceil(s.length / 4) },
      secrets: { get: async () => undefined },
      config: { repoIntelEnabled: flagOn, promptLog: promptMode },
      db: { select: () => ({ from: () => ({ where: async () => settingsRows }) }) },
    }) as unknown as Container;

  const logger = () => {
    const lines: unknown[] = [];
    const l = { info: (o: unknown) => lines.push(o), warn: () => {}, error: () => {}, debug: () => {} };
    return { l, lines };
  };

  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), 'dd-onb-'));
    clone = join(base, 'clone');
    await mkdir(join(clone, 'src'), { recursive: true });
    await writeFile(join(clone, 'src/a.ts'), 'a');
    await writeFile(join(clone, 'src/b.ts'), 'b');
    await writeFile(join(clone, 'README.md'), `# Title\n${README_SECRET}`);
    await writeFile(join(clone, 'package.json'), JSON.stringify({ scripts: { dev: 'x' } }));
    await writeFile(join(clone, 'pnpm-lock.yaml'), '');
    repoRow = { id: REPO, owner: 'o', name: 'r', clonePath: clone };
    stored = null;
    saves = 0;
    indexState = {};
    flagOn = true;
    ranked = ['src/a.ts', 'src/gone.ts'];
    chains = [['src/a.ts', 'src/b.ts']];
    settingsRows = [];
    llmCalls = [];
    promptLines = [];
    promptMode = 'off';
    const mock = new MockLLMProvider('openai', { structuredBySchema: { [SCHEMA_NAME]: GOOD } });
    llmImpl = (req) => mock.completeStructured(req as never);
    llmFactory = async () => ({
      completeStructured: async (req: unknown) => {
        llmCalls.push(req);
        return llmImpl(req);
      },
    });
  });
  afterEach(async () => {
    vi.useRealTimers();
    await rm(base, { recursive: true, force: true });
  });

  const svc = () => new OnboardingService(container(), store);

  describe('generate: preconditions', () => {
    it('404 for an unknown repo', async () => {
      await expect(svc().generate(WS, 'nope')).rejects.toBeInstanceOf(NotFoundError);
    });

    it('409 repo_not_ready without a clone, and nothing is saved', async () => {
      repoRow.clonePath = null;
      await expect(svc().generate(WS, REPO)).rejects.toMatchObject({ code: 'repo_not_ready', statusCode: 409 });
      expect(saves).toBe(0);
      expect(llmCalls).toHaveLength(0);
    });

    it('409 repo_not_ready when the clone directory is missing', async () => {
      repoRow.clonePath = join(base, 'missing');
      await expect(svc().generate(WS, REPO)).rejects.toMatchObject({ code: 'repo_not_ready' });
    });

    it('a concurrent second call gets generation_in_progress; the lock is released afterwards', async () => {
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      const mock = new MockLLMProvider('openai', { structuredBySchema: { [SCHEMA_NAME]: GOOD } });
      llmImpl = async (req) => {
        await gate;
        return mock.completeStructured(req as never);
      };
      const s = svc();
      const first = s.generate(WS, REPO);
      await new Promise((r) => setTimeout(r, 20));
      await expect(s.generate(WS, REPO)).rejects.toMatchObject({ code: 'generation_in_progress', statusCode: 409 });
      expect(llmCalls).toHaveLength(1);
      release();
      expect((await first).attempt.outcome).toBe('full');
      expect((await s.generate(WS, REPO)).attempt.outcome).toBe('full');
    });

    it('releases the lock after an error', async () => {
      const s = svc();
      repoRow.clonePath = clone;
      const git = container().git as MockGitClient;
      vi.spyOn(MockGitClient.prototype, 'currentHead').mockRejectedValueOnce(new Error('no head'));
      void git;
      await expect(s.generate(WS, REPO)).rejects.toMatchObject({ code: 'repo_not_ready' });
      expect((await s.generate(WS, REPO)).attempt.outcome).toBe('full');
    });
  });

  describe('generate: skeleton without the LLM', () => {
    it.each([
      ['flag_off', () => (flagOn = false)],
      ['index_missing', () => (indexState = { status: 'degraded', lastIndexedSha: '' })],
      ['index_partial', () => (indexState = { status: 'partial' })],
      ['index_failed', () => (indexState = { status: 'failed' })],
    ])('%s -> skeleton, LLM not called', async (reason, arrange) => {
      arrange();
      const res = await svc().generate(WS, REPO);
      expect(llmCalls).toHaveLength(0);
      expect(res.attempt).toEqual({ outcome: 'skeleton', status_reasons: [reason] });
      expect(res.tour.mode).toBe('skeleton');
      expect(res.tour.model).toBeNull();
      expect(res.tour.first_tasks.items).toEqual([]);
      expect(res.tour.first_tasks.note).toBeTruthy();
      expect(res.tour.run_steps.items.map((c) => c.command)).toEqual(['pnpm install', 'pnpm run dev']);
      expect(res.tour.architecture.diagram).toBeNull();
      expect(res.tour.commit_sha).toBe('commit1');
      expect(stored?.mode).toBe('skeleton');
    });

    it('does not show a ranked path that is missing from the clone', async () => {
      flagOn = false;
      ranked = ['src/a.ts', 'src/gone.ts'];
      const res = await svc().generate(WS, REPO);
      expect(res.tour.critical_paths.items.map((p) => p.path)).toEqual(['src/a.ts']);
    });
  });

  describe('generate: LLM failures fall back to a skeleton', () => {
    it('missing key (ConfigError) -> llm_not_configured', async () => {
      llmFactory = async () => {
        throw new ConfigError('no key');
      };
      const res = await svc().generate(WS, REPO);
      expect(res.attempt.status_reasons).toEqual(['llm_not_configured']);
    });
    it('a throw -> llm_failed', async () => {
      llmImpl = async () => {
        throw new Error('boom');
      };
      expect((await svc().generate(WS, REPO)).attempt.status_reasons).toEqual(['llm_failed']);
    });
    it('a schema error -> llm_invalid_output', async () => {
      llmImpl = async () => {
        throw new Error('Response failed schema validation');
      };
      expect((await svc().generate(WS, REPO)).attempt.status_reasons).toEqual(['llm_invalid_output']);
    });
    it('a timeout -> llm_failed', async () => {
      // Real file I/O precedes the LLM call, so fake only the timeout timers and advance them repeatedly.
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      llmImpl = () => new Promise(() => {});
      let done = false;
      const p = svc()
        .generate(WS, REPO)
        .finally(() => (done = true));
      for (let i = 0; i < 200 && !done; i++) {
        await new Promise((r) => setImmediate(r));
        vi.advanceTimersByTime(80_000);
      }
      expect((await p).attempt.status_reasons).toEqual(['llm_failed']);
    });
  });

  describe('generate: full tour', () => {
    it('drops invented paths, unchosen reasons, bad commands and a diagram with click', async () => {
      const res = await svc().generate(WS, REPO);
      expect(res.attempt).toEqual({ outcome: 'full', status_reasons: [] });
      const t = res.tour;
      expect(t.mode).toBe('full');
      expect(t.model).toEqual({ provider: 'openrouter', model: 'deepseek/deepseek-v4-flash' });
      expect(t.critical_paths.items).toEqual([{ path: 'src/a.ts', reason: 'entry point' }]);
      expect(t.reading_path.items).toEqual([
        { path: 'src/a.ts', why: '' },
        { path: 'src/b.ts', why: 'wiring' },
      ]);
      expect(t.first_tasks.items).toHaveLength(1);
      expect(t.first_tasks.items[0]!.files).toEqual(['src/a.ts']);
      expect(t.run_steps.items).toEqual([{ command: 'pnpm install' }]);
      expect(t.architecture.diagram).toBe('flowchart LR\n A-->B');
      expect(t.index_sha).toBe('idx1');
      expect(t.files_indexed).toBe(7);

      llmImpl = async (req) =>
        new MockLLMProvider('openai', {
          structuredBySchema: { [SCHEMA_NAME]: { ...GOOD, diagram: 'flowchart LR\n A-->B\n click A call' } },
        }).completeStructured(req as never);
      const again = await svc().generate(WS, REPO);
      expect(again.tour.architecture.diagram).toBeNull();
    });

    it('sends the guard-wrapped input and previews no repo text', async () => {
      promptMode = 'verbose';
      const { l, lines } = logger();
      await svc().generate(WS, REPO, l);
      const req = llmCalls[0] as { messages: { role: string; content: string }[] };
      expect(req.messages[1]!.content).toContain(README_SECRET);
      expect(req.messages[1]!.content).toContain('<untrusted source="file-1">');
      const prompt = lines.find((x) => (x as { event?: string }).event === 'prompt.assembled') as Record<string, unknown>;
      expect(prompt.feature).toBe('onboarding');
      const previews = prompt.previews as { label: string; preview: string }[];
      expect(previews.map((p) => p.label)).toEqual(['system_template']);
      expect(JSON.stringify(lines)).not.toContain(README_SECRET);
      void promptLines;
    });

    it('logs outcome, mode, reasons and counts but no file text', async () => {
      const { l, lines } = logger();
      await svc().generate(WS, REPO, l);
      const entry = lines.find((x) => (x as { outcome?: string }).outcome) as Record<string, unknown>;
      expect(entry).toMatchObject({ repoId: REPO, outcome: 'full', mode: 'full', reasons: [] });
      expect(entry.counts).toMatchObject({ critical: 1, reading: 2, run: 1, tasks: 1 });
      expect(JSON.stringify(lines)).not.toContain(README_SECRET);
    });
  });

  describe('generate: a stored full tour is kept', () => {
    it('returns the stored full tour with a skeleton attempt', async () => {
      const first = await svc().generate(WS, REPO);
      expect(first.tour.mode).toBe('full');
      flagOn = false;
      const second = await svc().generate(WS, REPO);
      expect(second.tour).toEqual(first.tour);
      expect(second.attempt).toEqual({ outcome: 'skeleton', status_reasons: ['flag_off'] });
      expect(stored?.mode).toBe('full');
    });
  });

  describe('get', () => {
    it('no tour: readiness with the default model; not stale', async () => {
      const res = await svc().get(WS, REPO);
      expect(res.tour).toBeNull();
      expect(res.readiness).toEqual({
        cloned: true,
        index_status: 'full',
        files_indexed: 7,
        index_sha: 'idx1',
        stale: false,
        model: { provider: 'openrouter', model: 'deepseek/deepseek-v4-flash' },
      });
      expect(llmCalls).toHaveLength(0);
    });

    it('uses the workspace model override', async () => {
      settingsRows = [{ key: 'feature_models', value: { onboarding: { provider: 'openai', model: 'gpt-x' } } }];
      expect((await svc().get(WS, REPO)).readiness.model).toEqual({ provider: 'openai', model: 'gpt-x' });
    });

    it('computes staleness against the stored index sha', async () => {
      const t = (await svc().generate(WS, REPO)).tour;
      expect((await svc().get(WS, REPO)).readiness.stale).toBe(false);
      indexState = { lastIndexedSha: 'idx2' };
      const res = await svc().get(WS, REPO);
      expect(res.tour).toEqual(t);
      expect(res.readiness.stale).toBe(true);
      indexState = { lastIndexedSha: '' };
      expect((await svc().get(WS, REPO)).readiness.stale).toBe(false);
    });

    it('reports not cloned and 404s for an unknown repo', async () => {
      repoRow.clonePath = null;
      expect((await svc().get(WS, REPO)).readiness.cloned).toBe(false);
      await expect(svc().get(WS, 'nope')).rejects.toBeInstanceOf(NotFoundError);
    });
  });
});
