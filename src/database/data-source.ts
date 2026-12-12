import { access } from 'node:fs/promises';
import { DataSource } from 'typeorm';
import { envSchema } from '../config/env.schema.js';
import { buildDataSourceOptions } from './database.options.js';

const envFile = `.env.${process.env.APP_ENV ?? 'local'}`;
const hasEnvFile = await access(envFile).then(
  () => true,
  () => false,
);
if (hasEnvFile) {
  process.loadEnvFile(envFile);
}

export default new DataSource(
  buildDataSourceOptions(envSchema.parse(process.env)),
);
