import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import { isAbsolute, resolve, sep } from 'node:path';

/** Upper bound for a single file read off a checkout (sources, configs, docs). */
export const MAX_CHECKOUT_FILE_BYTES = 2 * 1024 * 1024;

/**
 * Read a repository-relative file from a clone, or `null` when it can't be
 * read safely. A cloned repo is untrusted input — it can commit a symlink such
 * as `src/config.ts -> ../../../.env` that a plain `readFile(join(clone, rel))`
 * follows straight out of the checkout and into prompts, traces and the index.
 * Here the path must resolve (after symlinks) inside the clone, be a regular
 * file, and be at most `maxBytes`.
 *
 * `strictUtf8` (opt-in): a file that is not valid UTF-8 is refused instead of
 * being decoded with replacement characters.
 *
 * Returns `null` for every refusal (escape, missing, directory, too big,
 * unreadable) — callers treat "no content" as "skip this file".
 */
export async function readContainedFile(
  cloneRoot: string,
  rel: string,
  opts: { maxBytes?: number; strictUtf8?: boolean } = {},
): Promise<string | null> {
  const maxBytes = opts.maxBytes ?? MAX_CHECKOUT_FILE_BYTES;
  if (!rel || isAbsolute(rel) || rel.includes('\0')) return null;
  try {
    const realRoot = await realpath(cloneRoot);
    const real = await realpath(resolve(realRoot, rel));
    if (real === realRoot || !real.startsWith(realRoot.endsWith(sep) ? realRoot : realRoot + sep)) {
      return null;
    }
    const info = await stat(real);
    if (!info.isFile() || info.size > maxBytes) return null;
    if (!opts.strictUtf8) return await readFile(real, 'utf8');
    return new TextDecoder('utf-8', { fatal: true }).decode(await readFile(real));
  } catch {
    return null;
  }
}

/** Resolve `rel` inside the clone and return its real path, or `null` when it escapes or is unsafe. */
async function resolveContained(cloneRoot: string, rel: string): Promise<string | null> {
  if (isAbsolute(rel) || rel.includes('\0')) return null;
  const realRoot = await realpath(cloneRoot);
  const real = await realpath(resolve(realRoot, rel));
  const prefix = realRoot.endsWith(sep) ? realRoot : realRoot + sep;
  if (real !== realRoot && !real.startsWith(prefix)) return null;
  return real;
}

/**
 * True when `rel` resolves (after symlinks) inside the clone to a regular
 * file. No read and no size cap: this only answers "does it exist".
 */
export async function containedFileExists(cloneRoot: string, rel: string): Promise<boolean> {
  if (!rel) return false;
  try {
    const real = await resolveContained(cloneRoot, rel);
    if (real === null) return false;
    return (await stat(real)).isFile();
  } catch {
    return false;
  }
}

/**
 * Non-recursive listing of a directory inside the clone, sorted by name.
 * Symbolic links and `.git` are skipped; `[]` on any error or escape.
 */
export async function listContainedDir(
  cloneRoot: string,
  rel = '',
): Promise<{ name: string; kind: 'file' | 'dir' }[]> {
  try {
    const real = await resolveContained(cloneRoot, rel);
    if (real === null) return [];
    const entries = await readdir(real, { withFileTypes: true });
    return entries
      .filter((e) => e.name !== '.git' && !e.isSymbolicLink() && (e.isFile() || e.isDirectory()))
      .map((e) => ({ name: e.name, kind: e.isDirectory() ? ('dir' as const) : ('file' as const) }))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  } catch {
    return [];
  }
}
