import { describe, expect, it, vi } from 'vitest';
import { TriageRepository } from './repository.js';
import { TriageService } from './service.js';

function fakeDb(state: string | undefined) {
  const limit = vi.fn().mockResolvedValue(state ? [{ findingId: 'f1', state }] : []);
  const where = vi.fn().mockReturnValue({ limit });
  const from = vi.fn().mockReturnValue({ where });
  const select = vi.fn().mockReturnValue({ from });
  const onConflictDoUpdate = vi.fn().mockResolvedValue(undefined);
  const values = vi.fn().mockReturnValue({ onConflictDoUpdate, then: (r: (v: unknown) => void) => r(undefined) });
  const insert = vi.fn().mockReturnValue({ values });
  return { select, insert } as never;
}

describe('TriageService', () => {
  it('moves open -> accepted', async () => {
    const service = new TriageService(new TriageRepository(fakeDb(undefined)));
    await expect(service.transition('ws', 'u', 'f1', 'accepted')).resolves.toBe('accepted');
  });

  it('rejects fixed -> open', async () => {
    const service = new TriageService(new TriageRepository(fakeDb('fixed')));
    await expect(service.transition('ws', 'u', 'f1', 'open')).rejects.toThrow('cannot move');
  });
});
