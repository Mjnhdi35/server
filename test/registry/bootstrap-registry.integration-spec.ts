import { bootstrapRegistry } from '../../src/registry/bootstrap-registry.js';
import {
  connectRegistry,
  disconnect,
  dropEveryTable,
  tableNames,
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

  it('answers 503 until the registry is bootstrapped', async () => {
    await expect(context.records.list('books', {})).rejects.toMatchObject({
      code: 'REGISTRY_NOT_INITIALIZED',
      status: 503,
    });
  });

  it('creates the system tables, which describe themselves, and then changes nothing', async () => {
    const { knex, store, engine } = context;
    const names = ['changeset_log', 'column_registry', 'table_registry'];

    expect(await bootstrapRegistry(store, engine)).toBe(3);
    expect(await tableNames(knex)).toEqual(names);
    expect([...(await store.get()).keys()].toSorted()).toEqual(names);

    expect(await bootstrapRegistry(store, engine)).toBe(0);
  });
});
