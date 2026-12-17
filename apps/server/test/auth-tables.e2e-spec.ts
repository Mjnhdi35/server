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

const password = 'caller-password-1';

describe('users, roles and permissions through /api (e2e)', () => {
  let app: INestApplication<App>;
  let knex: Knex;
  let admin: string;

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
    admin = await signInAs('admin@example.com', 'admin');
  });

  afterAll(async () => {
    await app.close();
  });

  const server = () => app.getHttpServer();

  async function signInAs(email: string, roleName?: string): Promise<string> {
    await request(server()).post('/auth/sign-up').send({ email, password });
    if (roleName !== undefined) {
      await grantRole(knex, email, roleName);
    }
    const signIn = await request(server())
      .post('/auth/sign-in')
      .send({ email, password })
      .expect(200);
    return signIn.body.data.accessToken;
  }

  const as = (token: string) => ({
    get: (path: string) =>
      request(server()).get(path).set('Authorization', `Bearer ${token}`),
    post: (path: string, body: object) =>
      request(server())
        .post(path)
        .set('Authorization', `Bearer ${token}`)
        .send(body),
    patch: (path: string, body: object) =>
      request(server())
        .patch(path)
        .set('Authorization', `Bearer ${token}`)
        .send(body),
    delete: (path: string) =>
      request(server()).delete(path).set('Authorization', `Bearer ${token}`),
  });

  async function userIdOf(email: string): Promise<string> {
    const response = await as(admin)
      .get('/api/users')
      .query({ filter: { email } })
      .expect(200);
    return response.body.data[0].id;
  }

  async function tableIdOf(name: string): Promise<string> {
    const response = await as(admin)
      .get('/api/table_registry')
      .query({ filter: { name } })
      .expect(200);
    return response.body.data[0].id;
  }

  it('answers 401 when no access token is sent', async () => {
    await request(server()).post('/api/users').send({}).expect(401);
  });

  it('creates a user for an admin: 201 with a UUID, the email normalized, no hash', async () => {
    const response = await as(admin)
      .post('/api/users', { email: ' New@Example.com ', password })
      .expect(201);

    expect(response.body.data).toMatchObject({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      email: 'new@example.com',
    });
    expect(JSON.stringify(response.body)).not.toMatch(/password/i);
  });

  it('answers 409 for a taken email and 422 for an unknown field', async () => {
    await as(admin)
      .post('/api/users', { email: 'admin@example.com' })
      .expect(409);
    const response = await as(admin)
      .post('/api/users', { email: 'x@example.com', role: 'admin' })
      .expect(422);

    expect(response.body.code).toBe('INVALID_RECORD');
  });

  it('answers 422 for an id that is not a UUID and 404 for an unknown one', async () => {
    await as(admin).get('/api/users/12').expect(422);
    await as(admin)
      .get('/api/users/01900000-0000-7000-8000-000000000000')
      .expect(404);
  });

  it('lets a member read users, which sign-up grants, but not create them', async () => {
    const member = await signInAs('member@example.com');

    await as(member).get('/api/users').expect(200);
    const response = await as(member)
      .post('/api/users', { email: 'x@example.com' })
      .expect(403);

    expect(response.body.code).toBe('FORBIDDEN');
  });

  it('answers 409 for a duplicate role and 422 for a name with uppercase letters', async () => {
    await as(admin).post('/api/roles', { name: 'member' }).expect(409);
    await as(admin).post('/api/roles', { name: 'Editor' }).expect(422);
  });

  it('answers 422 when assigning a role that does not exist', async () => {
    const response = await as(admin)
      .post('/api/user_roles', {
        user_id: await userIdOf('admin@example.com'),
        role_id: '01900000-0000-7000-8000-000000000000',
      })
      .expect(422);

    expect(response.body.code).toBe('REFERENCE_NOT_FOUND');
  });

  it('gives and takes a table permission at once, without waiting for the cache', async () => {
    const editor = await signInAs('editor@example.com');
    await as(editor).get('/api/roles').expect(403);
    const role = await as(admin)
      .post('/api/roles', { name: 'editor' })
      .expect(201);
    await as(admin)
      .post('/api/table_permissions', {
        role_id: role.body.data.id,
        table_id: await tableIdOf('roles'),
        action: 'read',
      })
      .expect(201);
    const link = await as(admin)
      .post('/api/user_roles', {
        user_id: await userIdOf('editor@example.com'),
        role_id: role.body.data.id,
      })
      .expect(201);

    await as(editor).get('/api/roles').expect(200);

    await as(admin).delete(`/api/user_roles/${link.body.data.id}`).expect(200);
    await as(editor).get('/api/roles').expect(403);
  });

  it('needs read on the referenced table to read through a reference', async () => {
    const role = await as(admin)
      .post('/api/roles', { name: 'auditor' })
      .expect(201);
    await as(admin)
      .post('/api/table_permissions', {
        role_id: role.body.data.id,
        table_id: await tableIdOf('user_roles'),
        action: 'read',
      })
      .expect(201);
    const member = await signInAs('auditor@example.com', 'auditor');

    await as(member).get('/api/user_roles').query({ fields: 'id' }).expect(200);
    await as(member)
      .get('/api/user_roles')
      .query({ fields: 'id,role_id.name' })
      .expect(403);
  });

  it('answers 409 to a change that would leave no admin', async () => {
    const response = await as(admin)
      .delete(`/api/users/${await userIdOf('admin@example.com')}`)
      .expect(409);

    expect(response.body.code).toBe('LAST_ADMIN');
  });

  it('answers 422 to an update of a role assignment', async () => {
    const links = await as(admin).get('/api/user_roles').expect(200);

    const response = await as(admin)
      .patch(`/api/user_roles/${links.body.data[0].id}`, {})
      .expect(422);

    expect(response.body.code).toBe('ROW_NOT_UPDATABLE');
  });
});
