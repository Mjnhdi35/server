import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import type { Knex } from 'knex';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/configure-app.js';
import { REDIS_CLIENT } from '../src/redis/redis.constants.js';
import type { Redis } from 'ioredis';
import { clearRateLimitCounters } from './support/rate-limit.js';
import { clearUsers, knexOf } from './support/e2e-database.js';

const password = 'correct-horse-battery';

describe('authentication (e2e)', () => {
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

  beforeEach(async () => {
    await clearRateLimitCounters(app.get<Redis>(REDIS_CLIENT));
    await clearUsers(knex);
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers 201 with the new user and never the password hash', async () => {
    const response = await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({ email: 'new@example.com', password })
      .expect(201);

    expect(response.body.data.email).toBe('new@example.com');
    expect(response.body.data.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');
  });

  it('answers 409 when the email is already signed up', async () => {
    await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({ email: 'taken@example.com', password })
      .expect(201);

    await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({ email: 'taken@example.com', password })
      .expect(409);
  });

  it('answers 400 when the password is shorter than 12 characters', async () => {
    await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({ email: 'short@example.com', password: 'too-short' })
      .expect(400);
  });

  it('answers 200 with an access token and a refresh token for the right password', async () => {
    await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({ email: 'signin@example.com', password })
      .expect(201);

    const response = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: 'signin@example.com', password })
      .expect(200);

    expect(response.body.data.accessToken).toEqual(expect.any(String));
    expect(response.body.data.refreshToken).toEqual(expect.any(String));
    expect(response.body.data.expiresIn).toBe(900);
  });

  it('answers 401 with the same body for a wrong password and an unknown email', async () => {
    await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({ email: 'known@example.com', password })
      .expect(201);

    const wrongPassword = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: 'known@example.com', password: 'wrong-password-here' })
      .expect(401);
    const unknownEmail = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: 'unknown@example.com', password })
      .expect(401);

    expect(wrongPassword.body).toEqual(unknownEmail.body);
  });

  it('answers 403 to a bearer token of a member on POST /api/users, which needs create on users', async () => {
    await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({ email: 'caller@example.com', password })
      .expect(201);
    const signIn = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: 'caller@example.com', password })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/users')
      .set('Authorization', `Bearer ${signIn.body.data.accessToken}`)
      .send({ email: 'created@example.com' })
      .expect(403);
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
    return response.body.data.refreshToken;
  }

  it('answers 200 with a new refresh token in place of the one presented', async () => {
    const refreshToken = await signInAs('rotate@example.com');

    const response = await request(app.getHttpServer())
      .post('/auth/token/refresh')
      .send({ refreshToken })
      .expect(200);

    expect(response.body.data.accessToken).toEqual(expect.any(String));
    expect(response.body.data.refreshToken).not.toBe(refreshToken);
  });

  it('answers 401 for a spent refresh token and revokes the family of the new one', async () => {
    const spent = await signInAs('reuse@example.com');
    const refreshed = await request(app.getHttpServer())
      .post('/auth/token/refresh')
      .send({ refreshToken: spent })
      .expect(200);

    await request(app.getHttpServer())
      .post('/auth/token/refresh')
      .send({ refreshToken: spent })
      .expect(401);
    await request(app.getHttpServer())
      .post('/auth/token/refresh')
      .send({ refreshToken: refreshed.body.data.refreshToken })
      .expect(401);
  });

  it('answers 401 for a refresh token after it was revoked', async () => {
    const refreshToken = await signInAs('signout@example.com');

    await request(app.getHttpServer())
      .post('/auth/token/revoke')
      .send({ refreshToken })
      .expect(200);

    await request(app.getHttpServer())
      .post('/auth/token/refresh')
      .send({ refreshToken })
      .expect(401);
  });

  it('answers 200 when revoking a refresh token that was never issued', async () => {
    await request(app.getHttpServer())
      .post('/auth/token/revoke')
      .send({ refreshToken: 'never-issued-token' })
      .expect(200);
  });

  it('answers 401 when refreshing for a user deleted after sign-in', async () => {
    const refreshToken = await signInAs('deleted@example.com');
    await knex('users').where({ email: 'deleted@example.com' }).delete();

    await request(app.getHttpServer())
      .post('/auth/token/refresh')
      .send({ refreshToken })
      .expect(401);
  });

  it('answers 401 to the sign-in of a user whose deleted_at is set', async () => {
    await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({ email: 'gone@example.com', password })
      .expect(201);
    await knex('users')
      .where({ email: 'gone@example.com' })
      .update({ deleted_at: new Date() });

    await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: 'gone@example.com', password })
      .expect(401);
  });
});
