import { describe, expect, it, vi } from 'vitest';
import { ApiError, ApiUnreachableError, HttpDevDigestApi } from '../src/api.js';
import { errorText } from '../src/errors.js';
import { IDS } from './fixtures.js';

const reply = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(
    async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
  );

const failure = async (fetch: typeof globalThis.fetch) => {
  const api = new HttpDevDigestApi({ fetch });
  return api.listAgents().then(
    () => {
      throw new Error('expected a failure');
    },
    (err: unknown) => err as ApiError,
  );
};

describe('HttpDevDigestApi requests', () => {
  it('builds each URL on the default base URL', async () => {
    const fetch = reply([]);
    const api = new HttpDevDigestApi({ fetch });
    await api.listAgents();
    await api.listRepos();
    await api.lookupPull('acme/api', 42);
    await api.listPullRuns(IDS.pr);
    await api.getRun(IDS.run);
    await api.listConventions(IDS.repo);
    await api.getBlastRadius(IDS.pr);

    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      'http://127.0.0.1:3001/agents',
      'http://127.0.0.1:3001/repos',
      'http://127.0.0.1:3001/pulls/lookup?repo=acme%2Fapi&number=42',
      `http://127.0.0.1:3001/pulls/${IDS.pr}/runs`,
      `http://127.0.0.1:3001/runs/${IDS.run}`,
      `http://127.0.0.1:3001/repos/${IDS.repo}/conventions`,
      `http://127.0.0.1:3001/pulls/${IDS.pr}/blast`,
    ]);
    expect(fetch.mock.calls[0]![1]?.method).toBeUndefined();
    expect(fetch.mock.calls[0]![1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it('POSTs the agent id and honours a custom base URL', async () => {
    const fetch = reply({ pr_id: IDS.pr, runs: [], reviews: [] });
    await new HttpDevDigestApi({ fetch, baseUrl: 'http://api.test:9/' }).startReview(
      IDS.pr,
      IDS.security,
    );

    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(`http://api.test:9/pulls/${IDS.pr}/review`);
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({ 'content-type': 'application/json' });
    expect(JSON.parse(init?.body as string)).toEqual({ agentId: IDS.security });
  });
});

describe('HttpDevDigestApi failures', () => {
  it('ECONNREFUSED points at dev.sh', async () => {
    const err = await failure(async () => {
      throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
    });
    expect(err).toBeInstanceOf(ApiUnreachableError);
    expect(errorText(err)).toBe(
      'DevDigest API is not reachable at http://127.0.0.1:3001. Start it with ./scripts/dev.sh.',
    );
  });

  it('reports a timeout as an API error', async () => {
    const err = await failure(async () => {
      throw new DOMException('timed out', 'TimeoutError');
    });
    expect(errorText(err)).toBe('DevDigest API error timeout: No response within 15s.');
  });

  it('429 becomes the rate limit hint', async () => {
    const body = { error: { code: 'internal_error', message: 'Rate limit exceeded' } };
    expect(errorText(await failure(reply(body, 429)))).toBe(
      'Review rate limit (10/min) hit. Retry in ~60s.',
    );
  });

  it('reads status and code from the error envelope', async () => {
    const body = { error: { code: 'pr_not_found', message: 'Not imported.' } };
    const err = await failure(reply(body, 404));
    expect(err).toMatchObject({ status: 404, code: 'pr_not_found' });
    expect(errorText(err)).toBe('DevDigest API error pr_not_found: Not imported.');
  });

  it('copes with a non-JSON error or success body', async () => {
    expect(await failure(reply('<html>', 502))).toMatchObject({ code: 'http_502' });
    expect(await failure(reply('<html>'))).toMatchObject({ code: 'invalid_response' });
  });
});
