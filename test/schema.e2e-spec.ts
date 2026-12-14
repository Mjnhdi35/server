import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Redis } from 'ioredis';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/configure-app.js';
import { REDIS_CLIENT } from '../src/redis/redis.constants.js';
import { Role } from '../src/roles/role.entity.js';
import { UserRole } from '../src/roles/user-role.entity.js';
import { User } from '../src/users/user.entity.js';
import { clearRateLimitCounters } from './support/rate-limit.js';

describe('schema API (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  const email = `schema-${Date.now()}@example.com`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await clearRateLimitCounters(app.get<Redis>(REDIS_CLIENT));
  });

  async function signUpAndSignIn(address: string): Promise<string> {
    await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({ email: address, password: 'schema-password-1' })
      .expect(201);
    const signIn = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: address, password: 'schema-password-1' })
      .expect(200);
    const token: unknown = signIn.body.data.accessToken;
    if (typeof token !== 'string') throw new Error('no access token');
    return token;
  }

  async function grantAdmin(address: string): Promise<void> {
    const user = await dataSource
      .getRepository(User)
      .findOneByOrFail({ email: address });
    const role = await dataSource
      .getRepository(Role)
      .findOneByOrFail({ name: 'admin' });
    await dataSource
      .getRepository(UserRole)
      .insert({ userId: user.id, roleId: role.id });
  }

  it('answers 401 when no token is sent', async () => {
    await request(app.getHttpServer()).get('/schema/tables').expect(401);
  });

  it('answers 403 when the caller lacks schema:read', async () => {
    const token = await signUpAndSignIn(`member-${email}`);

    const response = await request(app.getHttpServer())
      .get('/schema/tables')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);

    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('answers 503 with a stable code when the registry has not been bootstrapped', async () => {
    const token = await signUpAndSignIn(`admin-${email}`);
    await grantAdmin(`admin-${email}`);

    const response = await request(app.getHttpServer())
      .get('/schema/tables')
      .set('Authorization', `Bearer ${token}`)
      .expect(503);

    expect(response.body.error.code).toBe('REGISTRY_NOT_INITIALIZED');
  });

  it('answers 400 when the body of a new table is not valid', async () => {
    const token = await signUpAndSignIn(`writer-${email}`);
    await grantAdmin(`writer-${email}`);

    const response = await request(app.getHttpServer())
      .post('/schema/tables')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'books', columns: 'not-a-list' })
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_FAILED');
  });
});
