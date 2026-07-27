import { z } from 'zod';

export const intEnv = (opts: { min?: number; max?: number } = {}) => {
  let schema = z.coerce.number().int();
  if (opts.min !== undefined) schema = schema.min(opts.min);
  if (opts.max !== undefined) schema = schema.max(opts.max);
  return schema;
};

export const portEnv = () => intEnv({ min: 1, max: 65535 });

export const requiredStr = () => z.string().min(1);

export const urlEnv = (protocols: readonly string[]) =>
  z.string().refine(
    (value) => {
      try {
        return protocols.includes(new URL(value).protocol);
      } catch {
        return false;
      }
    },
    { message: `must be a URL with protocol ${protocols.join(' or ')}` },
  );

export const nodeEnv = () =>
  z.enum(['development', 'production', 'test']).default('development');
