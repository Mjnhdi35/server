import type { DataSourceOptions } from 'typeorm';
import type { Env } from '../config/env.schema.js';
import { User } from '../users/user.entity.js';

export function buildDataSourceOptions(env: Env): DataSourceOptions {
  return {
    type: 'mysql',
    host: env.DB_HOST,
    port: env.DB_PORT,
    database: env.DB_NAME,
    username: env.DB_USERNAME,
    password: env.DB_PASSWORD,
    entities: [User],
    migrations: [],
    synchronize: false,
    migrationsRun: false,
    // MySQL 8.4 defaults to caching_sha2_password, which needs TLS or the server's RSA key on a
    // first TCP login. Local and CI databases run on loopback without TLS, so the key is fetched
    // there. Production must use TLS and leave this off.
    extra: {
      allowPublicKeyRetrieval: env.NODE_ENV !== 'production',
    },
  };
}
