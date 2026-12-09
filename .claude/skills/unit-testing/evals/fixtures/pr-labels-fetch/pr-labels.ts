export interface PrLabel {
  name: string;
  color: string;
}

export interface FetchLabelsOptions {
  retries?: number;
  backoffMs?: number;
}

export function parseLabels(payload: unknown): PrLabel[] {
  if (!Array.isArray(payload)) return [];
  return payload
    .filter((l): l is { name: string; color?: unknown } => typeof l?.name === 'string' && l.name.length > 0)
    .map((l) => ({ name: l.name, color: typeof l.color === 'string' ? `#${l.color.replace(/^#/, '')}` : '#cccccc' }));
}

export async function fetchPrLabels(
  baseUrl: string,
  repoId: string,
  number: number,
  { retries = 2, backoffMs = 500 }: FetchLabelsOptions = {},
): Promise<PrLabel[]> {
  let attempt = 0;
  for (;;) {
    const res = await fetch(`${baseUrl}/repos/${encodeURIComponent(repoId)}/pulls/${number}/labels`);
    if (res.ok) return parseLabels(await res.json());
    if (res.status < 500 || attempt >= retries) {
      throw new Error(`labels request failed: ${res.status}`);
    }
    attempt += 1;
    await new Promise((resolve) => setTimeout(resolve, backoffMs * 2 ** (attempt - 1)));
  }
}
