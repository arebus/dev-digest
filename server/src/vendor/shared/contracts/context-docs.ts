import { z } from 'zod';

export const ContextDocCategory = z.enum(['specs', 'docs', 'insights']);
export type ContextDocCategory = z.infer<typeof ContextDocCategory>;

export const ContextDoc = z.object({
  path: z.string(),
  folder: z.string(),
  category: ContextDocCategory,
  size_bytes: z.number().int(),
  tokens: z.number().int(),
  used_by_agents: z.number().int(),
});
export type ContextDoc = z.infer<typeof ContextDoc>;

export const ContextDocList = z.object({
  repo_id: z.string(),
  clone_sha: z.string().nullable(),
  synced_at: z.string().nullable(),
  globs: z.array(z.string()),
  max_doc_tokens: z.number().int(),
  max_run_tokens: z.number().int(),
  truncated: z.boolean(),
  total_tokens: z.number().int(),
  docs: z.array(ContextDoc),
});
export type ContextDocList = z.infer<typeof ContextDocList>;

export const ContextDocContentQuery = z.object({ path: z.string().min(1).max(1024) });
export type ContextDocContentQuery = z.infer<typeof ContextDocContentQuery>;

export const ContextDocContent = z.object({
  path: z.string(),
  content: z.string(),
  tokens: z.number().int(),
});
export type ContextDocContent = z.infer<typeof ContextDocContent>;

export const ContextDocRepoQuery = z.object({ repoId: z.string().uuid() });
export type ContextDocRepoQuery = z.infer<typeof ContextDocRepoQuery>;

/** Complete ordered list of attached document paths; duplicates are rejected. */
export const ContextDocAttachmentSave = z
  .object({ paths: z.array(z.string().min(1).max(1024)).max(500) })
  .refine((v) => new Set(v.paths).size === v.paths.length, {
    message: 'Duplicate paths are not allowed',
    path: ['paths'],
  });
export type ContextDocAttachmentSave = z.infer<typeof ContextDocAttachmentSave>;

export const SkillContextDocs = z.object({
  skill_id: z.string(),
  repo_id: z.string(),
  paths: z.array(z.string()),
});
export type SkillContextDocs = z.infer<typeof SkillContextDocs>;

export const AgentContextDocs = z.object({
  agent_id: z.string(),
  repo_id: z.string(),
  paths: z.array(z.string()),
  inherited: z.array(z.object({ skill_id: z.string(), skill_name: z.string(), paths: z.array(z.string()) })),
});
export type AgentContextDocs = z.infer<typeof AgentContextDocs>;
