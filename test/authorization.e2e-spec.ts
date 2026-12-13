import { Controller, Get, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/configure-app.js';
import { REDIS_CLIENT } from '../src/redis/redis.constants.js';
import type { Redis } from 'ioredis';
import { clearRateLimitCounters } from './support/rate-limit.js';
import { User } from '../src/users/user.entity.js';

const password = 'correct-horse-battery';

@Controller('unguarded')
class UnguardedController {
  @Get()
  read(): string {
    return 'ok';
  }
}

describe('authorization (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [UnguardedController],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    await clearRateLimitCounters(app.get<Redis>(REDIS_CLIENT));
    await dataSource.createQueryBuilder().delete().from(User).execute();
  });

  afterAll(async () => {
    await app.close();
  });

  async function signInAs(email: string): Promise<string> {
    await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({ email, password })
      .expect(201);
    const response = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email, password })
      .expect(200);
    return response.body.data.accessToken;
  }

  it('answers 403 to a signed-in caller of a handler that declares no check', async () => {
    const accessToken = await signInAs('guarded@example.com');

    await request(app.getHttpServer())
      .get('/unguarded')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(403);
  });

  it('answers 401 to an anonymous caller of a handler that declares no check', async () => {
    await request(app.getHttpServer()).get('/unguarded').expect(401);
  });

  it('answers 200 with the signed-in user on GET /me', async () => {
    const accessToken = await signInAs('me@example.com');

    const response = await request(app.getHttpServer())
      .get('/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(response.body.data.email).toBe('me@example.com');
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');
  });

  it('answers 401 on GET /me without a token', async () => {
    await request(app.getHttpServer()).get('/me').expect(401);
  });
});
