import { INTENT_TIMEOUT_MS } from '../intent/constants.js';

/** Input caps, in characters. */
export const MAX_TITLE_CHARS = 300;
export const MAX_DESCRIPTION_CHARS = 4_000;
export const MAX_ISSUE_CHARS = 3_000;
export const MAX_INTENT_CHARS = 3_000;
export const MAX_BLAST_CHARS = 3_000;
export const MAX_BLAST_FILES = 50;
export const MAX_DIFF_FILES = 150;
export const MAX_DIFF_STATS_CHARS = 6_000;
export const MAX_SPECS_TOTAL_CHARS = 8_000;
export const MAX_SPEC_DOC_CHARS = 4_000;
export const MAX_USER_MESSAGE_CHARS = 30_000;

/** Ends every text that was cut to fit a cap. */
export const TRUNCATED_MARKER = '[truncated]';

/** Limits applied to the model's answer. */
export const MAX_RISKS = 8;
export const MAX_FOCUS = 10;
export const MAX_SUMMARY_CHARS = 600;
export const MAX_RISK_TITLE_CHARS = 120;
export const MAX_RISK_EXPLANATION_CHARS = 500;
export const MAX_REASON_CHARS = 300;

/** Model call. Bump the version whenever the prompt or the input layout changes. */
export const BRIEF_PROMPT = 'brief.system.md';
export const BRIEF_PROMPT_VERSION = '1';
export const BRIEF_SCHEMA_NAME = 'PrBriefExtraction';
/** Same bound as the intent feature (REQ-69). */
export const BRIEF_TIMEOUT_MS = INTENT_TIMEOUT_MS;
