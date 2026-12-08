import type { Finding } from '@devdigest/shared';

export function archiveKey(workspaceId: string, reviewId: string): string {
  return `${workspaceId}/${reviewId}.json`;
}

export function encodeReview(review: { id: string; verdict: string | null; score: number | null }, findings: Finding[]): Uint8Array {
  return new TextEncoder().encode(JSON.stringify({ review, findings }));
}
