import type { SQL } from 'drizzle-orm';
import type { DigestEntry } from '@devdigest/shared';

export interface DigestRepositoryPort {
  entriesWhere(filter: SQL | undefined): Promise<DigestEntry[]>;
}
