import { migrationSource } from '../../src/database/migrations/index.js';
import { bootstrapRegistry } from '../../src/registry/bootstrap-registry.js';
import {
  connectRegistry,
  disconnect,
  dropEveryTable,
  type RegistryTestContext,
} from './support/registry-database.js';

describe('bootstrap of the registry (integration)', () => {
  let context: RegistryTestContext;

  beforeAll(async () => {
    context = await connectRegistry();
  });

  afterAll(async () => {
    await disconnect(context);
  });

  beforeEach(async () => {
    await dropEveryTable(context.knex);
    await context.store.invalidate();
  });

  it('answers 503 until the registry tables are migrated', async () => {
    await expect(context.records.list('books', {})).rejects.toMatchObject({
      code: 'REGISTRY_NOT_INITIALIZED',
      status: 503,
    });
  });

  it('refuses to run before the migration has created the registry tables', async () => {
    await expect(
      bootstrapRegistry(context.store, context.engine),
    ).rejects.toThrow('run npm run db:migrate first');
  });

  it('registers the system tables and their relations, which describe themselves, and then changes nothing', async () => {
    const { knex, store, engine } = context;
    await knex.migrate.latest({ migrationSource });

    expect(await bootstrapRegistry(store, engine)).toBe(12);
    expect([...(await store.get()).keys()].toSorted()).toEqual([
      'changeset_log',
      'column_registry',
      'relation_registry',
      'roles',
      'table_permissions',
      'table_registry',
      'user_roles',
      'users',
    ]);

    expect(await bootstrapRegistry(store, engine)).toBe(0);
  });

  it('sets the alias of a system relation that a database migrated earlier has without one', async () => {
    const { knex, store, engine } = context;
    await knex.migrate.latest({ migrationSource });
    await bootstrapRegistry(store, engine);
    await knex('relation_registry')
      .where({ many_table: 'column_registry' })
      .update({ one_alias: null });
    await store.invalidate();

    expect(await bootstrapRegistry(store, engine)).toBe(1);
    expect(
      await knex('relation_registry')
        .where({ many_table: 'column_registry' })
        .pluck('one_alias'),
    ).toEqual(['columns']);
  });
});
