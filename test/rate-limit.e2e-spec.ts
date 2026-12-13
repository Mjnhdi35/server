import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Redis } from 'ioredis';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/configure-app.js';
import { REDIS_CLIENT } from '../src/redis/redis.constants.js';
import { User } from '../src/users/user.entity.js';
import { clearRateLimitCounters } from './support/rate-limit.js';

const password = 'correct-horse-battery';

describe('sign-in rate limit (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let redis: Redis;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);
    redis = app.get<Redis>(REDIS_CLIENT);
  });

  beforeEach(async () => {
    await clearRateLimitCounters(redis);
    await dataSource.createQueryBuilder().delete().from(User).execute();
  });

  afterAll(async () => {
    await clearRateLimitCounters(redis);
    await app.close();
  });

  it('answers 429 to the sixth sign-in attempt within a minute', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app.getHttpServer())
        .post('/auth/sign-in')
        .send({ email: 'nobody@example.com', password: 'wrong-password-1' })
        .expect(401);
    }

    const response = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: 'nobody@example.com', password: 'wrong-password-1' })
      .expect(429);

    expect(response.body.error.code).toBe('TOO_MANY_REQUESTS');
  });

  it('answers 429 even with the right password while the client is blocked', async () => {
    await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({ email: 'blocked@example.com', password })
      .expect(201);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app.getHttpServer())
        .post('/auth/sign-in')
        .send({ email: 'blocked@example.com', password: 'wrong-password-1' })
        .expect(401);
    }

    await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: 'blocked@example.com', password })
      .expect(429);
  });
});
