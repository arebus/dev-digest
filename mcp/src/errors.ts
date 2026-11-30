/** Errors → `isError` tool results whose text tells the model what to do next. */
import type { CallToolResult } from '@modelcontextprotocol/server';
import { ApiError, ApiUnreachableError } from './api.js';
import { MESSAGES } from './descriptions.js';

/** A failure whose message is already the final model-facing text. */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolError';
  }
}

const trimPeriod = (text: string) => text.replace(/\.+$/, '');

export function errorText(err: unknown): string {
  if (err instanceof ToolError) return err.message;
  if (err instanceof ApiUnreachableError) return MESSAGES.api_unreachable(err.url);
  if (err instanceof ApiError) {
    if (err.status === 429) return MESSAGES.rate_limited;
    return MESSAGES.api_error(err.code, trimPeriod(err.message));
  }
  throw err;
}

/**
 * Run a tool body and wrap its output: `structuredContent` plus the same JSON as
 * text for clients that read only `content`. `onStale` fires on an unexpected
 * 404, which means a cached id may no longer exist.
 */
export async function respond(
  body: () => Promise<Record<string, unknown>>,
  onStale?: () => void,
): Promise<CallToolResult> {
  try {
    const output = await body();
    return {
      content: [{ type: 'text', text: JSON.stringify(output) }],
      structuredContent: output,
    };
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) onStale?.();
    return { isError: true, content: [{ type: 'text', text: errorText(err) }] };
  }
}
