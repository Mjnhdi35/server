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

  describe('a relation described through /api/column_registry', () => {
    const tables = ['e2e_books', 'e2e_authors'];

    const removeTables = async (): Promise<void> => {
      const tableIds = await knex('table_registry')
        .whereIn('name', tables)
        .pluck('id');
      await knex('column_registry')
        .whereIn('table_id', tableIds)
        .where({ kind: 'alias' })
        .delete();
      await knex('column_registry')
        .whereIn('table_id', tableIds)
        .update({ references_table_id: null, on_delete: null });
      await knex('table_registry')
        .whereIn('id', tableIds)
        .update({ primary_column_id: null });
      await knex('table_registry').whereIn('id', tableIds).delete();
      for (const name of tables) {
        await knex.schema.dropTableIfExists(name);
      }
    };

    beforeEach(async () => {
      await removeTables();
      await knex.schema.createTable('e2e_authors', (table) => {
        table.bigIncrements('id', { primaryKey: true });
        table.string('name', 255).notNullable();
      });
      await knex.schema.createTable('e2e_books', (table) => {
        table.bigIncrements('id', { primaryKey: true });
        table.string('title', 255).notNullable();
        table
          .bigInteger('author_id')
          .unsigned()
          .references('id')
          .inTable('e2e_authors');
      });
    });

    afterEach(removeTables);

    it('lets a client read the records that point to a record through its alias', async () => {
      const token = await signInAs('admin@example.com', 'admin');
      const send = (
        method: 'get' | 'post' | 'patch',
        path: string,
        body?: object,
      ) =>
        request(app.getHttpServer())
          [method](path)
          .set('Authorization', `Bearer ${token}`)
          .send(body);
      const authors = await send('post', '/api/table_registry', {
        name: 'e2e_authors',
        columns: [{ name: 'name', column_type: 'string', is_required: true }],
      }).expect(201);
      const books = await send('post', '/api/table_registry', {
        name: 'e2e_books',
        columns: [
          { name: 'title', column_type: 'string', is_required: true },
          { name: 'author_id', column_type: 'bigint' },
        ],
      }).expect(201);
      const authorsId: unknown = authors.body.data.id;
      const foreignKey = await send('get', '/api/column_registry')
        .query({
          filter: { table_id: String(books.body.data.id), name: 'author_id' },
        })
        .expect(200);
      const authorColumnId: unknown = foreignKey.body.data[0].id;
      await send('patch', `/api/column_registry/${String(authorColumnId)}`, {
        references_table_id: authorsId,
      }).expect(200);
      await send('post', '/api/column_registry', {
        table_id: authorsId,
        name: 'books',
        kind: 'alias',
        inverse_of_column_id: authorColumnId,
      }).expect(201);
      const author = await send('post', '/api/e2e_authors', {
        name: 'Herbert',
      }).expect(201);
      const authorId: unknown = author.body.data.id;
      await send('post', '/api/e2e_books', {
        title: 'Dune',
        author_id: authorId,
      }).expect(201);

      const response = await request(app.getHttpServer())
        .get('/api/e2e_authors')
        .query({ fields: 'name,books.title' })
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(response.body.data).toEqual([
        { name: 'Herbert', books: [{ title: 'Dune' }] },
      ]);
    });
  });
});
