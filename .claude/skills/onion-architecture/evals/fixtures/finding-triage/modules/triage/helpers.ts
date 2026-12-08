import type { TriageState } from './constants.js';

const ALLOWED: Record<TriageState, TriageState[]> = {
  open: ['accepted', 'rejected'],
  accepted: ['fixed', 'open'],
  rejected: ['open'],
  fixed: [],
};

export function canTransition(from: TriageState, to: TriageState): boolean {
  return ALLOWED[from].includes(to);
}
