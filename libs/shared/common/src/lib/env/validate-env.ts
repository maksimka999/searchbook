import type { ZodType } from 'zod';

export function createEnvValidator<T>(
  schema: ZodType<T>,
): (raw: Record<string, unknown>) => T {
  return (raw) => {
    const result = schema.safeParse(raw);

    if (!result.success) {
      const details = result.error.issues
        .map(
          (issue) =>
            `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`,
        )
        .join('\n');
      throw new Error(`Invalid environment configuration:\n${details}`);
    }

    return result.data;
  };
}
