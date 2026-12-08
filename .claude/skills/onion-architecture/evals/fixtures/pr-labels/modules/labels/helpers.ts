import type { PrLabel } from '@devdigest/shared';
import { MAX_LABEL_LENGTH } from './constants.js';
import type { LabelRow } from './repository.js';

export function normalizeLabelName(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, '-').slice(0, MAX_LABEL_LENGTH);
}

export function toLabelDto(row: LabelRow): PrLabel {
  return { id: row.id, name: row.name, color: row.color };
}
