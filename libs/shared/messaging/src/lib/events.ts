import { z } from 'zod';

export const apiActionEventSchema = z.object({
  eventId: z.string().min(1),
  requestId: z.string().min(1),
  service: z.string().min(1),
  type: z.enum(['api_action', 'error']),
  route: z.string().min(1),
  method: z.string().min(1),
  status: z.number().int().min(100).max(599),
  durationMs: z.number().nonnegative(),
  ts: z.number().int().positive(),
  message: z.string().optional(),
});

export type ApiActionEvent = z.infer<typeof apiActionEventSchema>;

export function parseApiActionEvent(
  payload: unknown,
): { ok: true; event: ApiActionEvent } | { ok: false; reason: string } {
  const result = apiActionEventSchema.safeParse(payload);

  return result.success
    ? { ok: true, event: result.data }
    : {
        ok: false,
        reason: result.error.issues.map((issue) => issue.message).join('; '),
      };
}
