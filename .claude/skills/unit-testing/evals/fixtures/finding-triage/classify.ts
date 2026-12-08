import { z } from 'zod';
import type { LLMProvider } from '../../vendor/shared/adapters.js';
import { normalizeTitle } from './normalize.js';

export const TriageSchema = z.object({
  category: z.enum(['bug', 'security', 'style', 'perf']),
  confidence: z.number().min(0).max(1),
});
export type Triage = z.infer<typeof TriageSchema>;

export interface TriageInput {
  title: string;
  body: string;
}

export type TriageResult = Triage & { source: 'llm' | 'fallback' };

const SECURITY_WORDS = /\b(sql|xss|token|secret|injection)\b/i;
const MIN_CONFIDENCE = 0.5;

function fallback(title: string): TriageResult {
  return {
    category: SECURITY_WORDS.test(title) ? 'security' : 'bug',
    confidence: 0,
    source: 'fallback',
  };
}

export async function classifyFinding(
  llm: LLMProvider,
  model: string,
  input: TriageInput,
): Promise<TriageResult> {
  const title = normalizeTitle(input.title);
  if (!title) return fallback(title);
  try {
    const res = await llm.completeStructured({
      model,
      schema: TriageSchema,
      schemaName: 'FindingTriage',
      temperature: 0,
      messages: [
        { role: 'system', content: 'Classify the code review finding.' },
        { role: 'user', content: `${title}\n\n${input.body.slice(0, 2000)}` },
      ],
    });
    if (res.data.confidence < MIN_CONFIDENCE) return fallback(title);
    return { ...res.data, source: 'llm' };
  } catch {
    return fallback(title);
  }
}
