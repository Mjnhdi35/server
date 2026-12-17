import { envSchema } from './env.schema.js';

const validEnv = {
  NODE_ENV: 'development',
  PORT: '3000',
  DB_HOST: '127.0.0.1',
  DB_PORT: '3306',
  DB_NAME: 'app',
  DB_USERNAME: 'app',
  DB_PASSWORD: 'secret',
  JWT_SECRET: 'a-test-secret-that-is-at-least-32-bytes',
  REDIS_URL: 'redis://127.0.0.1:6379',
};

describe('envSchema', () => {
  it('parses numeric values given as strings', () => {
    const result = envSchema.parse(validEnv);

    expect(result.PORT).toBe(3000);
    expect(result.DB_PORT).toBe(3306);
  });

  it('rejects a missing PORT instead of defaulting it', () => {
    const { PORT: _port, ...withoutPort } = validEnv;

    expect(envSchema.safeParse(withoutPort).success).toBe(false);
  });

  it('rejects a missing DB_PASSWORD', () => {
    const { DB_PASSWORD: _password, ...withoutPassword } = validEnv;

    expect(envSchema.safeParse(withoutPassword).success).toBe(false);
  });

  it('rejects an unknown NODE_ENV', () => {
    expect(
      envSchema.safeParse({ ...validEnv, NODE_ENV: 'staging' }).success,
    ).toBe(false);
  });

  it('rejects a JWT_SECRET shorter than 32 bytes', () => {
    expect(
      envSchema.safeParse({ ...validEnv, JWT_SECRET: 'too-short' }).success,
    ).toBe(false);
  });

  it('counts JWT_SECRET in bytes, not characters', () => {
    const twentyCharactersOfFortyBytes = 'é'.repeat(20);

    expect(
      envSchema.safeParse({
        ...validEnv,
        JWT_SECRET: twentyCharactersOfFortyBytes,
      }).success,
    ).toBe(true);
  });

  it('rejects a missing JWT_SECRET instead of defaulting it', () => {
    const { JWT_SECRET: _secret, ...withoutSecret } = validEnv;

    expect(envSchema.safeParse(withoutSecret).success).toBe(false);
  });

  it('rejects a REDIS_URL that is not a redis URL', () => {
    expect(
      envSchema.safeParse({ ...validEnv, REDIS_URL: 'http://localhost' })
        .success,
    ).toBe(false);
  });

  it('rejects a missing REDIS_URL instead of defaulting it', () => {
    const { REDIS_URL: _redis, ...withoutRedis } = validEnv;

    expect(envSchema.safeParse(withoutRedis).success).toBe(false);
  });

  it('rejects a DB_PORT that is not a positive integer', () => {
    expect(envSchema.safeParse({ ...validEnv, DB_PORT: 'abc' }).success).toBe(
      false,
    );
  });
});
