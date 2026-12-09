export function normalizeTitle(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '');
}
