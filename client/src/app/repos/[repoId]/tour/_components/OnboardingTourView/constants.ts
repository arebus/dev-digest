import type { OnboardingStatusReason } from "@devdigest/shared";

/** Section ids in page order; also the anchor ids and the i18n keys under `sections.*`. */
export const SECTION_ORDER = ["architecture", "critical", "run", "reading", "tasks"] as const;
export type SectionId = (typeof SECTION_ORDER)[number];

/** Status reasons for which a Resync can fix the cause (flag_off shows text only). */
export const RESYNC_REASONS: readonly OnboardingStatusReason[] = ["index_missing", "index_partial", "index_failed"];

export const COPIED_MS = 2000;
export const SKELETON_ROWS = 6;
export const PATH_MAX_CHARS = 48;
export const SHORT_SHA_LEN = 7;
