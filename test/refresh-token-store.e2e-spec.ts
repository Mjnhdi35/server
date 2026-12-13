import { AuthenticationStorage } from '@nestjs/authentication';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { Redis } from 'ioredis';
import { envSchema } from '../src/config/env.schema.js';
import { RefreshTokenRedisStore } from '../src/auth/refresh-token.redis-store.js';

process.loadEnvFile(`.env.${process.env.APP_ENV ?? 'local'}`);

describe('refresh token redis store (contract)', () => {
  const redis = new Redis(envSchema.parse(process.env).REDIS_URL);

  afterAll(async () => {
    await redis.quit();
  });

  const cases = authenticationStoreContract(
    () => ({
      refreshTokens: new RefreshTokenRedisStore(
        redis,
        new AuthenticationStorage(),
      ),
    }),
    { contracts: ['refreshTokens'], concurrent: true },
  );

  for (const contractCase of cases) {
    it(contractCase.name, () => contractCase.run());
  }
});
