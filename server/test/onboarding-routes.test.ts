import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';

const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
const UUID = '11111111-1111-4111-8111-111111111111';

describe('onboarding routes: validation (no DB needed)', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await buildApp({
      config,
      overrides: {
        auth: {
          currentUser: async () => ({ id: UUID, email: 'a@b.c', name: 'a' }),
          currentWorkspace: async () => ({ id: UUID, name: 'w' }),
        } as never,
      },
    });
  });
  afterAll(async () => {
    await app.close();
  });

  it('GET with a non-uuid id is 422', async () => {
    const res = await app.inject({ method: 'GET', url: '/repos/not-a-uuid/onboarding' });
    expect(res.statusCode).toBe(422);
  });

  it('POST generate with a non-uuid id is 422', async () => {
    const res = await app.inject({ method: 'POST', url: '/repos/not-a-uuid/onboarding/generate' });
    expect(res.statusCode).toBe(422);
  });
});
