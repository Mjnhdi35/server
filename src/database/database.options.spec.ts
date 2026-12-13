import { describe, expect, it } from 'vitest';
import { envSchema } from '../config/env.schema.js';
import { buildDataSourceOptions } from './database.options.js';

const connection = {
  PORT: '3000',
  DB_HOST: '127.0.0.1',
  DB_PORT: '3306',
  DB_NAME: 'app',
  DB_USERNAME: 'app',
  DB_PASSWORD: 'secret',
  JWT_SECRET: 'a-test-secret-that-is-at-least-32-bytes',
  REDIS_URL: 'redis://127.0.0.1:6379',
};

function optionsFor(nodeEnv: 'development' | 'test' | 'production') {
  return buildDataSourceOptions(
    envSchema.parse({ ...connection, NODE_ENV: nodeEnv }),
  );
}

describe('buildDataSourceOptions', () => {
  it('never synchronizes the schema and runs migrations only explicitly', () => {
    expect(optionsFor('development')).toMatchObject({
      type: 'mysql',
      synchronize: false,
      migrationsRun: false,
    });
  });

  it('allows the public key retrieval outside production', () => {
    expect(optionsFor('test')).toMatchObject({
      extra: { allowPublicKeyRetrieval: true },
    });
  });

  it('disables the public key retrieval in production', () => {
    expect(optionsFor('production')).toMatchObject({
      extra: { allowPublicKeyRetrieval: false },
    });
  });
});
