import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { walkContainedFiles, cloneSyncedAt } from '../src/platform/contained-walk.js';

describe('walkContainedFiles', () => {
  let base: string;
  let clone: string;
  const excludeDirs = new Set(['node_modules', '.git']);

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), 'dd-walk-'));
    clone = join(base, 'clone');
    await mkdir(join(clone, 'docs', 'deep'), { recursive: true });
    await mkdir(join(clone, 'node_modules', 'pkg', 'docs'), { recursive: true });
    await mkdir(join(clone, 'a', 'node_modules', 'docs'), { recursive: true });
    await mkdir(join(base, 'outside'), { recursive: true });
    await writeFile(join(clone, 'docs', 'b.md'), 'b');
    await writeFile(join(clone, 'docs', 'a.md'), 'a');
    await writeFile(join(clone, 'docs', 'deep', 'c.md'), 'c');
    await writeFile(join(clone, 'docs', 'skip.txt'), 'x');
    await writeFile(join(clone, 'node_modules', 'pkg', 'docs', 'n.md'), 'n');
    await writeFile(join(clone, 'a', 'node_modules', 'docs', 'n2.md'), 'n');
    await writeFile(join(base, 'outside', 'secret.md'), 's');
    await symlink(join(base, 'outside', 'secret.md'), join(clone, 'docs', 'link.md'));
    await symlink(join(base, 'outside'), join(clone, 'docs', 'linkdir'));
  });

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('returns sorted accepted files, skipping symlinks and excluded dirs at any depth', async () => {
    const files = await walkContainedFiles(clone, { excludeDirs, accept: (p) => p.endsWith('.md') });
    expect(files.map((f) => f.path)).toEqual(['docs/a.md', 'docs/b.md', 'docs/deep/c.md']);
    expect(files[0]).toMatchObject({ size: 1 });
    expect(files[0]!.mtimeMs).toBeGreaterThan(0);
  });

  it('returns [] for a missing root', async () => {
    expect(await walkContainedFiles(join(base, 'nope'), { excludeDirs, accept: () => true })).toEqual([]);
  });
});

describe('cloneSyncedAt', () => {
  it('uses FETCH_HEAD, falls back to HEAD, else null', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dd-sync-'));
    try {
      expect(await cloneSyncedAt(root)).toBeNull();
      await mkdir(join(root, '.git'));
      await writeFile(join(root, '.git', 'HEAD'), 'ref');
      const head = await cloneSyncedAt(root);
      expect(head).toBeInstanceOf(Date);
      await writeFile(join(root, '.git', 'FETCH_HEAD'), 'x');
      const { utimes } = await import('node:fs/promises');
      const t = new Date('2030-01-01T00:00:00Z');
      await utimes(join(root, '.git', 'FETCH_HEAD'), t, t);
      expect((await cloneSyncedAt(root))!.getTime()).toBe(t.getTime());
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
