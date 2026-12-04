/** Onboarding tour: caps, file names and the single home of every note sentence. */

export const MAX_CRITICAL_PATHS = 8;
export const MAX_READING_PATH = 10;
export const MAX_RUN_STEPS = 10;
export const MAX_FIRST_TASKS = 5;
export const MIN_FIRST_TASKS = 3;
export const MAX_TASK_FILES = 3;
export const MAX_DIAGRAM_CHARS = 4000;
export const MAX_COMMAND_CHARS = 200;
export const MAX_EXCERPTS = 8;
export const MAX_EXCERPT_TOKENS = 2000;

/** Below the 90 s NFR for a full generation. */
export const LLM_TIMEOUT_MS = 75_000;
export const PROMPT = 'onboarding.system.md';
export const SCHEMA_NAME = 'onboarding_tour';
/** The tour is always English (AC-21); there is no language setting. */
export const TOUR_LANGUAGE = 'English';

export const README_NAMES: readonly string[] = ['README.md', 'README.rst', 'README.txt', 'README'];

export const MANIFESTS: readonly string[] = [
  'package.json',
  'pyproject.toml',
  'go.mod',
  'Cargo.toml',
  'pom.xml',
  'build.gradle',
  'Gemfile',
  'composer.json',
];

/** Lockfile name → install command, in priority order. */
export const LOCKFILE_INSTALL: Readonly<Record<string, string>> = {
  'pnpm-lock.yaml': 'pnpm install',
  'package-lock.json': 'npm ci',
  'yarn.lock': 'yarn install',
  'bun.lockb': 'bun install',
  'poetry.lock': 'poetry install',
  'uv.lock': 'uv sync',
  'Cargo.lock': 'cargo build',
  'go.sum': 'go mod download',
};

/** Lockfile name → package manager used to run manifest scripts. */
export const LOCKFILE_PM: Readonly<Record<string, string>> = {
  'pnpm-lock.yaml': 'pnpm',
  'package-lock.json': 'npm',
  'yarn.lock': 'yarn',
  'bun.lockb': 'bun',
};

export const COMPOSE_FILES: readonly string[] = [
  'docker-compose.yml',
  'docker-compose.yaml',
  'compose.yml',
  'compose.yaml',
];
export const ENV_EXAMPLE = '.env.example';
export const SCRIPT_ORDER: readonly string[] = ['dev', 'start', 'build', 'test'];

/** Server-authored English notes shown inside an empty section (REQ-17, REQ-54). */
export const SECTION_NOTES = {
  needsIndex: 'Needs the repository index — resync the repository, then regenerate.',
  needsModel:
    'Needs the model — configure the Onboarding Tour model and its API key, then regenerate.',
  noManifests: 'No manifest, lockfile, compose file or .env.example found at the repository root.',
  noValidItems: 'The model returned no item that passed the file checks.',
} as const;
