export const TRIAGE_STATES = ['open', 'accepted', 'rejected', 'fixed'] as const;
export type TriageState = (typeof TRIAGE_STATES)[number];
