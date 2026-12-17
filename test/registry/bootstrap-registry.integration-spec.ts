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
      bootstrapRegistry(context.knex, context.store, context.engine),
    ).rejects.toThrow('run npm run db:migrate first');
  });

  it('registers the system tables and their relations, which describe themselves, and then changes nothing', async () => {
    const { knex, store, engine } = context;
    await knex.migrate.latest({ migrationSource });

    // users is registered by the migration already, for the member role's permission (ADR-0010),
    // so it gets its six columns and its soft-delete column (ADR-0011); the other six tables and
    // six relations are new.
    expect(await bootstrapRegistry(knex, store, engine)).toBe(19);
    expect([...(await store.get()).keys()].toSorted()).toEqual([
      'changeset_log',
      'column_registry',
      'roles',
      'table_permissions',
      'table_registry',
      'user_roles',
      'users',
    ]);

    expect(await bootstrapRegistry(knex, store, engine)).toBe(0);
  });

  it('sets the alias of a system relation that a database migrated earlier has without one', async () => {
    const { knex, store, engine } = context;
    await knex.migrate.latest({ migrationSource });
    await bootstrapRegistry(knex, store, engine);
    await knex('column_registry')
      .where({ kind: 'alias', name: 'columns' })
      .delete();
    await store.invalidate();

    expect(await bootstrapRegistry(knex, store, engine)).toBe(1);
    expect(
      (await store.get())
        .get('column_registry')
        ?.relations.find(({ manyColumn }) => manyColumn === 'table_id')
        ?.oneAlias,
    ).toBe('columns');
  });
});
