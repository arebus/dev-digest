import { readdir, stat } from 'node:fs/promises';
import type { Dirent } from 'node:fs';
import { join } from 'node:path';

export interface WalkedFile {
  /** Path relative to the root, posix separators. */
  path: string;
  size: number;
  mtimeMs: number;
}

export interface WalkOptions {
  /** Directory names skipped at any depth. */
  excludeDirs: ReadonlySet<string>;
  /** Called with the posix-relative path of every regular file; false = skip. */
  accept: (relPosix: string) => boolean;
}

/**
 * Walk a clone and return the regular files `accept` takes. A cloned repo is
 * untrusted: symbolic links (to files and directories) are never followed,
 * excluded directory names are skipped at any depth, unreadable directories
 * are skipped. Result is sorted by path. Reads must still go through
 * `readContainedFile`.
 */
export async function walkContainedFiles(root: string, opts: WalkOptions): Promise<WalkedFile[]> {
  const out: WalkedFile[] = [];
  await walkDir(root, '', opts, out);
  out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return out;
}

async function walkDir(root: string, rel: string, opts: WalkOptions, out: WalkedFile[]): Promise<void> {
  let entries: Dirent[];
  try {
    entries = (await readdir(join(root, rel), { withFileTypes: true })) as Dirent[];
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const childRel = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (opts.excludeDirs.has(entry.name)) continue;
      await walkDir(root, childRel, opts, out);
      continue;
    }
    if (!entry.isFile() || !opts.accept(childRel)) continue;
    try {
      const info = await stat(join(root, childRel));
      out.push({ path: childRel, size: info.size, mtimeMs: info.mtimeMs });
    } catch {
      continue;
    }
  }
}

/** When the clone was last synced: mtime of `.git/FETCH_HEAD`, else `.git/HEAD`, else null. */
export async function cloneSyncedAt(root: string): Promise<Date | null> {
  for (const name of ['FETCH_HEAD', 'HEAD']) {
    try {
      const info = await stat(join(root, '.git', name));
      if (info.isFile()) return info.mtime;
    } catch {
      // try the next candidate
    }
  }
  return null;
}
