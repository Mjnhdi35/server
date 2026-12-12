import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/configure-app.js';
import { User } from '../src/users/user.entity.js';

const password = 'correct-horse-battery';

describe('authentication (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;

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
    await dataSource.createQueryBuilder().delete().from(User).execute();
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

  it('lets a bearer token from sign-in reach a protected route', async () => {
    await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({ email: 'caller@example.com', password })
      .expect(201);
    const signIn = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: 'caller@example.com', password })
      .expect(200);

    await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', `Bearer ${signIn.body.data.accessToken}`)
      .send({ email: 'created@example.com' })
      .expect(201);
  });
});
