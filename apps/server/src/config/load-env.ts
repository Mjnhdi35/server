import { access } from 'node:fs/promises';
import { envSchema, type Env } from './env.schema.js';

/** For commands that run outside Nest. The app itself reads the file through ConfigModule. */
export async function loadEnv(): Promise<Env> {
  const envFile = `.env.${process.env.APP_ENV ?? 'local'}`;
  const hasEnvFile = await access(envFile).then(
    () => true,
    () => false,
  );
  if (hasEnvFile) {
    process.loadEnvFile(envFile);
  }
  return envSchema.parse(process.env);
}
