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

  it('registers the system tables, which describe themselves, and then changes nothing', async () => {
    const { knex, store, engine } = context;
    await knex.migrate.latest({ migrationSource });

    expect(await bootstrapRegistry(store, engine)).toBe(7);
    expect([...(await store.get()).keys()].toSorted()).toEqual([
      'changeset_log',
      'column_registry',
      'roles',
      'table_permissions',
      'table_registry',
      'user_roles',
      'users',
    ]);

    expect(await bootstrapRegistry(store, engine)).toBe(0);
  });
});
