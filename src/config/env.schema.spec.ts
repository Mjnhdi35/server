import { envSchema } from './env.schema.js';

const validEnv = {
  NODE_ENV: 'development',
  PORT: '3000',
  DB_HOST: '127.0.0.1',
  DB_PORT: '3306',
  DB_NAME: 'app',
  DB_USERNAME: 'app',
  DB_PASSWORD: 'secret',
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

  it('rejects a DB_PORT that is not a positive integer', () => {
    expect(envSchema.safeParse({ ...validEnv, DB_PORT: 'abc' }).success).toBe(
      false,
    );
  });
});
