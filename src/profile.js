import { z } from 'zod';

export const profileSchema = z
  .object({
    interests: z.string().trim().min(1).max(2000),
    projects: z
      .array(
        z.object({ name: z.string().trim().min(1).max(100), description: z.string().trim().min(1).max(600) }),
      )
      .max(30),
    provider: z.enum(['claude', 'codex', 'agy']),
  })
  .strict();
