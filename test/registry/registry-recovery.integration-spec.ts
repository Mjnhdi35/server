import type { DataSource } from 'typeorm';
import { encodeOperations } from '../../src/registry/changeset-operation-codec.js';
import type { ChangesetOperation } from '../../src/registry/changeset-operation.js';
import { RegistryChangesetEngine } from '../../src/registry/changeset-engine.js';
import { ddlStatementsFor } from '../../src/registry/mysql-ddl.js';
import { RegistryRepository } from '../../src/registry/registry.repository.js';
import {
  connectRegistryTestDatabase,
  resetRegistryWithSystemTables,
} from './support/registry-database.js';

const idColumn = {
  name: 'id',
  type: 'bigint' as const,
  isRequired: true,
  isUnique: false,
  isPrimaryKey: true,
  isAutoIncrement: true,
  position: 1,
};
const noteColumn = {
  name: 'note',
  type: 'string' as const,
  isRequired: false,
  isUnique: false,
  isPrimaryKey: false,
  isAutoIncrement: false,
  position: 2,
};

const ordersChangeset: ChangesetOperation[] = [
  {
    kind: 'createTable',
    table: {
      name: 'orders',
      description: null,
      isSystem: false,
      columns: [idColumn],
    },
  },
  {
    kind: 'insertTableRow',
    name: 'orders',
    description: null,
    isSystem: false,
    version: 1,
  },
  { kind: 'insertColumnRow', tableName: 'orders', column: idColumn },
  { kind: 'addColumn', tableName: 'orders', column: noteColumn },
  { kind: 'insertColumnRow', tableName: 'orders', column: noteColumn },
  { kind: 'bumpTableVersion', tableName: 'orders' },
];

const ordersStatements = ordersChangeset.flatMap(ddlStatementsFor);

describe('registry recovery against MySQL (integration)', () => {
  let dataSource: DataSource;
  let repository: RegistryRepository;
  let engine: RegistryChangesetEngine;

  beforeAll(async () => {
    dataSource = await connectRegistryTestDatabase();
    repository = new RegistryRepository(dataSource);
    engine = new RegistryChangesetEngine(dataSource, repository);
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await resetRegistryWithSystemTables(dataSource);
  });

  async function simulateStopAfter(completedStatements: number): Promise<void> {
    await repository.recordPendingChangeset(
      'orders-changeset',
      encodeOperations(ordersChangeset),
    );
    for (const statement of ordersStatements.slice(0, completedStatements)) {
      await dataSource.query(statement);
    }
    await repository.markDdlDone('orders-changeset', completedStatements);
  }

  async function changesetRow(
    name: string,
  ): Promise<{ status: string; error_message: string | null }> {
    const rows: { status: string; error_message: string | null }[] =
      await dataSource.query(
        'SELECT status, error_message FROM changeset_log WHERE name = ?',
        [name],
      );
    const row = rows[0];
    if (row === undefined) throw new Error(`no changeset row named ${name}`);
    return row;
  }

  it('finishes a changeset that stopped after its first DDL statement', async () => {
    await simulateStopAfter(1);

    const results = await engine.recoverPending();

    expect(results).toEqual([{ name: 'orders-changeset', status: 'applied' }]);
    expect(await changesetRow('orders-changeset')).toEqual({
      status: 'applied',
      error_message: null,
    });
    const orders = await repository.findTable('orders');
    expect(orders?.columns.map((column) => column.name)).toEqual([
      'id',
      'note',
    ]);
    expect(orders?.version).toBe(2);
  });

  it('writes the registry rows of a changeset whose DDL finished before the stop', async () => {
    await simulateStopAfter(ordersStatements.length);

    const results = await engine.recoverPending();

    expect(results).toEqual([{ name: 'orders-changeset', status: 'applied' }]);
    const orders = await repository.findTable('orders');
    expect(orders?.columns.map((column) => column.name)).toEqual([
      'id',
      'note',
    ]);
    expect(orders?.version).toBe(2);
  });

  it('marks the changeset failed when a statement repeats after a stop before the counter was written', async () => {
    await repository.recordPendingChangeset(
      'orders-changeset',
      encodeOperations(ordersChangeset),
    );
    await dataSource.query(ordersStatements[0] ?? '');

    const results = await engine.recoverPending();

    expect(results).toEqual([
      {
        name: 'orders-changeset',
        status: 'failed',
        message: expect.stringMatching(/already exists/),
      },
    ]);
    const row = await changesetRow('orders-changeset');
    expect(row.status).toBe('failed');
    expect(row.error_message).toMatch(/already exists/);
    expect(await repository.findTable('orders')).toBeNull();
  });

  it('reports the registry as initialized only while table_registry exists', async () => {
    expect(await repository.isInitialized()).toBe(true);

    await dataSource.query('SET FOREIGN_KEY_CHECKS = 0');
    await dataSource.query('DROP TABLE table_registry');
    await dataSource.query('SET FOREIGN_KEY_CHECKS = 1');

    expect(await repository.isInitialized()).toBe(false);
  });

  it('returns no results when no changeset is pending', async () => {
    expect(await engine.recoverPending()).toEqual([]);
  });
});
