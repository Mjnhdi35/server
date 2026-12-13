import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/configure-app.js';
import { REDIS_CLIENT } from '../src/redis/redis.constants.js';
import type { Redis } from 'ioredis';
import { clearRateLimitCounters } from './support/rate-limit.js';
import { uuidBinaryTransformer } from '../src/database/uuid-binary.transformer.js';
import { Role } from '../src/roles/role.entity.js';
import { UserRole } from '../src/roles/user-role.entity.js';
import { User } from '../src/users/user.entity.js';

describe('POST /users (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let accessToken: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    await clearRateLimitCounters(app.get<Redis>(REDIS_CLIENT));
    await dataSource.createQueryBuilder().delete().from(User).execute();
    await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({ email: 'caller@example.com', password: 'caller-password-1' })
      .expect(201);
    const signIn = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: 'caller@example.com', password: 'caller-password-1' })
      .expect(200);
    accessToken = signIn.body.data.accessToken;
    await grantRole('caller@example.com', 'admin');
  });

  afterAll(async () => {
    await app.close();
  });

  async function grantRole(email: string, roleName: string): Promise<void> {
    const user = await dataSource
      .getRepository(User)
      .findOneByOrFail({ email });
    const role = await dataSource
      .getRepository(Role)
      .findOneByOrFail({ name: roleName });
    await dataSource
      .getRepository(UserRole)
      .insert({ userId: user.id, roleId: role.id });
  }

  async function signInAs(email: string): Promise<string> {
    await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({ email, password: 'member-password-1' })
      .expect(201);
    const signIn = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email, password: 'member-password-1' })
      .expect(200);
    return signIn.body.data.accessToken;
  }

  it('answers 401 when no access token is sent', async () => {
    await request(app.getHttpServer())
      .post('/users')
      .send({ email: 'anonymous@example.com' })
      .expect(401);
  });

  it('answers 201 with a UUID id when the email is new', async () => {
    const response = await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ email: 'first@example.com' })
      .expect(201);

    expect(response.body.data.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(response.body.data.email).toBe('first@example.com');
  });

  it('stores the email trimmed and lowercased', async () => {
    const response = await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ email: '  Mixed.Case@Example.COM ' })
      .expect(201);

    expect(response.body.data.email).toBe('mixed.case@example.com');
  });

  it('answers 409 when the email is already registered', async () => {
    await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ email: 'taken@example.com' })
      .expect(201);

    const response = await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ email: 'taken@example.com' })
      .expect(409);

    expect(response.body.error.code).toBe('CONFLICT');
  });

  it('answers 400 when the email is not valid', async () => {
    await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ email: 'not-an-email' })
      .expect(400);
  });

  it('answers 400 when an unknown field is sent', async () => {
    await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ email: 'extra@example.com', role: 'admin' })
      .expect(400);
  });

  it('answers 403 when the caller has no users:write permission', async () => {
    const memberToken = await signInAs('member@example.com');

    await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ email: 'blocked@example.com' })
      .expect(403);
  });

  it('answers 200 with the user when the caller has users:read', async () => {
    const created = await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ email: 'readable@example.com' })
      .expect(201);

    const response = await request(app.getHttpServer())
      .get(`/users/${created.body.data.id}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(response.body.data.email).toBe('readable@example.com');
  });

  it('answers 404 when no user has the requested id', async () => {
    await request(app.getHttpServer())
      .get('/users/0190f2b0-0000-7000-8000-000000000000')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(404);
  });

  it('answers 400 when the user id is not a UUID', async () => {
    await request(app.getHttpServer())
      .get('/users/not-a-uuid')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(400);
  });

  it('answers 200 to a member, whose default role grants users:read', async () => {
    const memberToken = await signInAs('reader@example.com');
    const created = await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ email: 'visible@example.com' })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/users/${created.body.data.id}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
  });

  it('answers 403 to a caller who holds no role', async () => {
    const memberToken = await signInAs('roleless@example.com');
    const user = await dataSource
      .getRepository(User)
      .findOneByOrFail({ email: 'roleless@example.com' });
    await dataSource
      .createQueryBuilder()
      .delete()
      .from(UserRole)
      .where('userId = :userId', {
        userId: uuidBinaryTransformer.to(user.id),
      })
      .execute();
    const created = await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ email: 'unseen@example.com' })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/users/${created.body.data.id}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);
  });
});
