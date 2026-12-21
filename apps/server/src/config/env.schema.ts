import { z } from '@monorepo/validation';

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']),
  PORT: z.coerce.number().int().positive(),
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().positive(),
  DB_NAME: z.string().min(1),
  DB_USERNAME: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  JWT_SECRET: z
    .string()
    .refine((secret) => Buffer.byteLength(secret, 'utf8') >= 32, {
      message: 'JWT_SECRET must be at least 32 bytes',
    }),
  REDIS_URL: z.string().regex(/^rediss?:\/\//, {
    message: 'REDIS_URL must start with redis:// or rediss://',
  }),
});

export type Env = z.infer<typeof envSchema>;
