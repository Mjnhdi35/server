import knex, { type Knex } from 'knex';
import type { Env } from '../config/env.schema.js';

export const KNEX = Symbol('KNEX');

export function createKnex(env: Env): Knex {
  const connection = {
    host: env.DB_HOST,
    port: env.DB_PORT,
    database: env.DB_NAME,
    user: env.DB_USERNAME,
    password: env.DB_PASSWORD,
    // A JSON number loses precision above 2^53, so BIGINT values arrive as strings.
    supportBigNumbers: true,
    bigNumberStrings: true,
    // datetime columns hold UTC (ADR-0008); without this, mysql2 reads them in local time.
    timezone: 'Z',
    // See buildDataSourceOptions: local databases run without TLS.
    allowPublicKeyRetrieval: env.NODE_ENV !== 'production',
  };
  return knex({ client: 'mysql2', connection });
}
