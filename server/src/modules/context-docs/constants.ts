/** Directory names never walked for project documents (any depth). */
export const EXCLUDED_DIRS: readonly string[] = [
  'node_modules',
  'dist',
  'build',
  'coverage',
  '.next',
  'out',
  'vendor',
  '.git',
];

/** Documents returned by one list request (the response is flagged `truncated` beyond it). */
export const MAX_LISTED_DOCS = 500;

export const TRUNCATED_MARKER = '[truncated]';

/** First line of every injected document body. */
export const PATH_LINE_PREFIX = 'path: ';

/** Label used when counting a document outside a run (the run index is not known yet). */
export const RUN_LABEL_FIRST = 'spec-0';

/** Largest file a document may have. */
export const MAX_DOC_BYTES = 2 * 1024 * 1024;

export const DOC_CATEGORIES = ['specs', 'docs', 'insights'] as const;
