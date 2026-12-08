import type { Bookmark } from '@devdigest/shared';
import type { BookmarkRow } from './repository.js';
import { DEFAULT_BOOKMARK_LIMIT, MAX_NOTE_LENGTH } from './constants.js';

export function bookmarkLimit(): number {
  const fromEnv = Number(process.env.BOOKMARK_LIMIT);
  return Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : DEFAULT_BOOKMARK_LIMIT;
}

export function canAddBookmark(currentCount: number): boolean {
  return currentCount < bookmarkLimit();
}

export function normalizeNote(note: string | undefined): string | null {
  const trimmed = note?.trim() ?? '';
  if (!trimmed) return null;
  return trimmed.slice(0, MAX_NOTE_LENGTH);
}

export function toBookmarkDto(row: BookmarkRow): Bookmark {
  return {
    id: row.id,
    pullId: row.pullId,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
  };
}
