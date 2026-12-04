import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readContainedFile, containedFileExists, listContainedDir } from '../src/platform/contained-read.js';
import { parseChangedFiles } from '../src/adapters/astgrep/index.js';

/**
 * S6 — a cloned repo is untrusted: a committed symlink must never let a read
 * escape the clone (into ~/.devdigest/secrets.json, .env, …).
 */
describe('readContainedFile', () => {
  let base: string;
  let clone: string;

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), 'dd-contained-'));
    clone = join(base, 'clone');
    await mkdir(join(clone, 'src'), { recursive: true });
    // Parseable TS, so a leaked read would surface as an extra symbol.
    await writeFile(join(base, 'secret.env'), 'export function leakedSecret() { return 1; }\n');
    await writeFile(join(clone, 'src', 'ok.ts'), 'export const ok = 1;\n');
    await symlink(join(base, 'secret.env'), join(clone, 'src', 'evil.ts'));
    await symlink('ok.ts', join(clone, 'src', 'alias.ts'));
    await writeFile(join(clone, 'big.txt'), 'x'.repeat(64));
    await writeFile(join(clone, 'bad.md'), Buffer.from([0x68, 0x69, 0xff, 0xfe, 0x0a]));
  });

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('reads a regular file inside the clone', async () => {
    expect(await readContainedFile(clone, 'src/ok.ts')).toBe('export const ok = 1;\n');
  });

  it('follows a symlink that stays inside the clone', async () => {
    expect(await readContainedFile(clone, 'src/alias.ts')).toBe('export const ok = 1;\n');
  });

  it('refuses a symlink pointing outside the clone', async () => {
    expect(await readContainedFile(clone, 'src/evil.ts')).toBeNull();
  });

  it('refuses ../ traversal, absolute paths, directories and oversize files', async () => {
    expect(await readContainedFile(clone, '../secret.env')).toBeNull();
    expect(await readContainedFile(clone, join(base, 'secret.env'))).toBeNull();
    expect(await readContainedFile(clone, 'src')).toBeNull();
    expect(await readContainedFile(clone, 'big.txt', { maxBytes: 10 })).toBeNull();
    expect(await readContainedFile(clone, 'missing.ts')).toBeNull();
  });

  it('the diff-scoped ast-grep parse skips an escaping symlink', async () => {
    const both = await parseChangedFiles(clone, ['src/ok.ts', 'src/evil.ts']);
    const okOnly = await parseChangedFiles(clone, ['src/ok.ts']);
    expect(both.symbols).toEqual(okOnly.symbols);
    expect(JSON.stringify(both)).not.toContain('leakedSecret');
  });

  it('strictUtf8 refuses invalid UTF-8; the default still decodes it', async () => {
    expect(await readContainedFile(clone, 'bad.md')).toContain('hi');
    expect(await readContainedFile(clone, 'bad.md', { strictUtf8: true })).toBeNull();
    expect(await readContainedFile(clone, 'src/ok.ts', { strictUtf8: true })).toBe('export const ok = 1;\n');
  });
});

describe('containedFileExists / listContainedDir', () => {
  let base: string;
  let clone: string;

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), 'dd-contained-ls-'));
    clone = join(base, 'clone');
    await mkdir(join(clone, 'src'), { recursive: true });
    await mkdir(join(clone, '.git'), { recursive: true });
    await writeFile(join(base, 'secret.txt'), 'secret');
    await writeFile(join(clone, 'src', 'ok.ts'), 'x');
    await writeFile(join(clone, 'b.md'), 'b');
    await writeFile(join(clone, 'a.md'), 'a');
    await writeFile(join(clone, 'huge.bin'), Buffer.alloc(2 * 1024 * 1024 + 1));
    await symlink(join(base, 'secret.txt'), join(clone, 'src', 'evil.ts'));
    await symlink(base, join(clone, 'outdir'));
  });

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('is true for a regular file, false for a directory or a missing file', async () => {
    expect(await containedFileExists(clone, 'src/ok.ts')).toBe(true);
    expect(await containedFileExists(clone, 'src')).toBe(false);
    expect(await containedFileExists(clone, 'src/missing.ts')).toBe(false);
    expect(await containedFileExists(clone, '')).toBe(false);
    expect(await containedFileExists(clone, '/etc/passwd')).toBe(false);
  });

  it('is false for a symlink escaping the clone and true for a file over 2 MB', async () => {
    expect(await containedFileExists(clone, 'src/evil.ts')).toBe(false);
    expect(await containedFileExists(clone, 'outdir/secret.txt')).toBe(false);
    expect(await containedFileExists(clone, 'huge.bin')).toBe(true);
  });

  it('lists sorted entries, skipping symlinks and .git', async () => {
    expect(await listContainedDir(clone)).toEqual([
      { name: 'a.md', kind: 'file' },
      { name: 'b.md', kind: 'file' },
      { name: 'huge.bin', kind: 'file' },
      { name: 'src', kind: 'dir' },
    ]);
    expect(await listContainedDir(clone, 'src')).toEqual([{ name: 'ok.ts', kind: 'file' }]);
  });

  it('returns [] for a missing dir, an escaping link and an absolute path', async () => {
    expect(await listContainedDir(clone, 'nope')).toEqual([]);
    expect(await listContainedDir(clone, 'outdir')).toEqual([]);
    expect(await listContainedDir(clone, '/etc')).toEqual([]);
    expect(await listContainedDir(join(base, 'missing-root'))).toEqual([]);
  });
});
