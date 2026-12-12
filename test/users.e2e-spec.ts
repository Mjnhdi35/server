import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/configure-app.js';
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
  });

  afterAll(async () => {
    await app.close();
  });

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
});
