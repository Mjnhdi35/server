import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Redis } from 'ioredis';
import type { Knex } from 'knex';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/configure-app.js';
import { REDIS_CLIENT } from '../src/redis/redis.constants.js';
import { clearUsers, grantRole, knexOf } from './support/e2e-database.js';
import { clearRateLimitCounters } from './support/rate-limit.js';

const password = 'records-password-1';

describe('records API (e2e)', () => {
  let app: INestApplication<App>;
  let knex: Knex;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    knex = knexOf(app);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await clearRateLimitCounters(app.get<Redis>(REDIS_CLIENT));
    await clearUsers(knex);
  });

  async function signInAs(email: string, roleName?: string): Promise<string> {
    await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({ email, password })
      .expect(201);
    if (roleName !== undefined) {
      await grantRole(knex, email, roleName);
    }
    const signIn = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email, password })
      .expect(200);
    const token: unknown = signIn.body.data.accessToken;
    if (typeof token !== 'string') throw new Error('no access token');
    return token;
  }

  it('answers 401 when no token is sent', async () => {
    await request(app.getHttpServer()).get('/api/table_registry').expect(401);
  });

  it('answers 403 when no role of the caller may read the table', async () => {
    const token = await signInAs('member@example.com');

    const response = await request(app.getHttpServer())
      .get('/api/table_registry')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);

    expect(response.body.code).toBe('FORBIDDEN');
  });

  it('answers 200 with the registered tables to an admin', async () => {
    const token = await signInAs('admin@example.com', 'admin');

    const response = await request(app.getHttpServer())
      .get('/api/table_registry')
      .query({ fields: 'name', sort: 'name' })
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body.data).toContainEqual({ name: 'users' });
  });

  it('lets only an admin read the changeset log', async () => {
    const admin = await signInAs('admin@example.com', 'admin');
    const member = await signInAs('member@example.com');

    await request(app.getHttpServer())
      .get('/api/changeset_log')
      .set('Authorization', `Bearer ${admin}`)
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/changeset_log')
      .set('Authorization', `Bearer ${member}`)
      .expect(403);
  });
});
