import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api.js';
import { Resolver } from '../src/resolve.js';
import { agent, FakeApi, IDS } from './fixtures.js';

const setup = () => {
  const api = new FakeApi();
  return { api, resolver: new Resolver(api) };
};
const repoRef = { id: IDS.repo, fullName: 'Acme/api' };

describe('Resolver.repo', () => {
  it('matches full_name case-insensitively or by id, and caches it', async () => {
    const { api, resolver } = setup();
    await expect(resolver.repo('acme/API')).resolves.toEqual(repoRef);
    await expect(resolver.repo(IDS.repo)).resolves.toEqual(repoRef);
    await expect(resolver.repo('Acme/api')).resolves.toEqual(repoRef);
    expect(api.calls).toEqual(['listRepos']);
  });

  it('names the known repos when it is not added', async () => {
    await expect(setup().resolver.repo('x/y')).rejects.toThrow(
      'Repo "x/y" is not added in DevDigest. Known: Acme/api. Add it in the DevDigest UI.',
    );
  });
});

describe('Resolver.pull', () => {
  it('looks a number or numeric string up once', async () => {
    const { api, resolver } = setup();
    await expect(resolver.pull(repoRef, 42)).resolves.toEqual({ id: IDS.pr, label: 42 });
    await expect(resolver.pull(repoRef, '42')).resolves.toEqual({ id: IDS.pr, label: 42 });
    expect(api.calls).toEqual(['lookupPull Acme/api 42']);
  });

  it('passes a uuid through without calling the API', async () => {
    const { api, resolver } = setup();
    await expect(resolver.pull(repoRef, IDS.pr)).resolves.toEqual({ id: IDS.pr, label: IDS.pr });
    expect(api.calls).toEqual([]);
  });

  it.each([7, 'abc', '0', '4.5'])('reports %s as not imported', async (input) => {
    await expect(setup().resolver.pull(repoRef, input)).rejects.toThrow(
      `PR #${input} is not imported in Acme/api.`,
    );
  });

  it('translates repo_not_found from the lookup and drops the cache', async () => {
    const { api, resolver } = setup();
    await resolver.repo('Acme/api');
    api.lookupPull = async () => {
      api.repos = [];
      throw new ApiError(404, 'repo_not_found', 'gone');
    };
    await expect(resolver.pull(repoRef, 42)).rejects.toThrow('Known: none.');
    await expect(resolver.repo('Acme/api')).rejects.toThrow('is not added');
  });

  it('lets other API errors through', async () => {
    const { api, resolver } = setup();
    api.failure = new ApiError(500, 'internal_error', 'Internal error');
    await expect(resolver.pull(repoRef, 42)).rejects.toBe(api.failure);
  });
});

describe('Resolver.agent', () => {
  it.each([IDS.security, 'security', 'SECURITY', 'sec'])('resolves %s', async (input) => {
    await expect(setup().resolver.agent(input)).resolves.toMatchObject({ id: IDS.security });
  });

  it('prefers an exact name over a longer one sharing the prefix', async () => {
    const { api, resolver } = setup();
    api.agents.push(agent(IDS.unknown, 'Security Deep'));
    await expect(resolver.agent('security')).resolves.toMatchObject({ id: IDS.security });
  });

  it('rejects an ambiguous prefix and lists enabled agents', async () => {
    const { api, resolver } = setup();
    api.agents.push(agent(IDS.unknown, 'Security Deep'));
    await expect(resolver.agent('secu')).rejects.toThrow(
      'Agent "secu" not found. Available: Security, Performance, Security Deep. Call list_agents.',
    );
  });

  it('still resolves a disabled agent (the server decides)', async () => {
    await expect(setup().resolver.agent('style')).resolves.toMatchObject({ enabled: false });
  });
});
