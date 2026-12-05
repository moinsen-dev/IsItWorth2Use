import { z } from 'zod';

export const projectSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(600).default(''),
});
export const profileSchema = z
  .object({
    interests: z.string().trim().min(1).max(2000),
    locale: z.enum(['de', 'en']).default('de'),
    includeKajuto: z.boolean().default(false),
    projects: z.array(projectSchema).max(100),
    provider: z.enum(['claude', 'codex', 'agy']),
  })
  .strict();
