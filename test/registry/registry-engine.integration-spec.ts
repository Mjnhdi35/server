import { access, readFile } from 'node:fs/promises';
import { DataSource } from 'typeorm';
import { envSchema } from '../../src/config/env.schema.js';
import { buildDataSourceOptions } from '../../src/database/database.options.js';
import { bootstrapDocumentSchema } from '../../src/registry/bootstrap-document.schema.js';
import { RegistryChangesetEngine } from '../../src/registry/changeset-engine.js';
import { planChangeset } from '../../src/registry/plan-changeset.js';
import { RegistryRepository } from '../../src/registry/registry.repository.js';

const REGISTRY_TEST_DATABASE = 'registry_it';

async function loadEnvFileIfPresent(): Promise<void> {
  const envFile = `.env.${process.env.APP_ENV ?? 'local'}`;
  const exists = await access(envFile).then(
    () => true,
    () => false,
  );
  if (exists) {
    process.loadEnvFile(envFile);
  }
}

async function loadSystemDocument() {
  const text = await readFile(
    new URL('../../src/registry/bootstrap/system-tables.json', import.meta.url),
    'utf8',
  );
  return bootstrapDocumentSchema.parse(JSON.parse(text));
}

const customersDocument = bootstrapDocumentSchema.parse({
  format: 1,
  tables: [
    {
      name: 'customers',
      columns: [
        {
          name: 'id',
          type: 'bigint',
          isPrimaryKey: true,
          isAutoIncrement: true,
        },
        { name: 'email', type: 'string', isRequired: true, isUnique: true },
      ],
    },
  ],
});

describe('registry engine against MySQL (integration)', () => {
  let dataSource: DataSource;
  let repository: RegistryRepository;
  let engine: RegistryChangesetEngine;

  beforeAll(async () => {
    await loadEnvFileIfPresent();
    const env = envSchema.parse(process.env);
    dataSource = new DataSource(
      buildDataSourceOptions({ ...env, DB_NAME: REGISTRY_TEST_DATABASE }),
    );
    await dataSource.initialize();
    repository = new RegistryRepository(dataSource);
    engine = new RegistryChangesetEngine(dataSource, repository);
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await dropEveryTable(dataSource);
    const plan = planChangeset(await loadSystemDocument(), []);
    if (plan.status !== 'planned')
      throw new Error('system bootstrap must plan');
    await engine.apply('bootstrap', plan.operations, { logged: false });
  });

  it('creates the three system tables and registers them', async () => {
    const tables = await tableNames(dataSource);
    const registered = await repository.loadTables();

    expect(tables).toEqual(
      expect.arrayContaining([
        'table_registry',
        'column_registry',
        'changeset_log',
      ]),
    );
    expect(registered.map((table) => table.name).sort()).toEqual([
      'changeset_log',
      'column_registry',
      'table_registry',
    ]);
    expect(
      registered.every((table) => table.isSystem && table.version === 1),
    ).toBe(true);
  });

  it('applies a changeset, creates the physical table and marks the changeset applied', async () => {
    const plan = planChangeset(
      customersDocument,
      await repository.loadTables(),
    );
    if (plan.status !== 'planned') throw new Error('customers must plan');

    await engine.apply('create-customers', plan.operations, { logged: true });

    expect(await tableNames(dataSource)).toContain('customers');
    expect(await changesetStatus(dataSource, 'create-customers')).toBe(
      'applied',
    );
    const customers = (await repository.loadTables()).find(
      (table) => table.name === 'customers',
    );
    expect(customers?.columns.map((column) => column.name)).toEqual([
      'id',
      'email',
    ]);
    expect(await createStatement(dataSource, 'customers')).toContain(
      'PRIMARY KEY (`id`)',
    );
  });

  it('records a failed changeset and leaves the registry as it was', async () => {
    const before = await repository.loadTables();
    const broken = [
      {
        kind: 'addColumn' as const,
        tableName: 'missing_table',
        column: {
          name: 'x',
          type: 'integer' as const,
          isRequired: false,
          isUnique: false,
          isPrimaryKey: false,
          isAutoIncrement: false,
          position: 0,
        },
      },
    ];

    await expect(
      engine.apply('broken', broken, { logged: true }),
    ).rejects.toThrow();

    expect(await changesetStatus(dataSource, 'broken')).toBe('failed');
    expect(await repository.loadTables()).toEqual(before);
  });

  it('bumps the table version and adds the column when a column is added', async () => {
    const first = planChangeset(
      customersDocument,
      await repository.loadTables(),
    );
    if (first.status !== 'planned') throw new Error('customers must plan');
    await engine.apply('create-customers', first.operations, { logged: true });

    const extended = bootstrapDocumentSchema.parse({
      format: 1,
      tables: [
        {
          name: 'customers',
          columns: [
            {
              name: 'id',
              type: 'bigint',
              isPrimaryKey: true,
              isAutoIncrement: true,
            },
            { name: 'email', type: 'string', isRequired: true, isUnique: true },
            { name: 'age', type: 'integer' },
          ],
        },
      ],
    });
    const second = planChangeset(extended, await repository.loadTables());
    if (second.status !== 'planned') throw new Error('extension must plan');
    await engine.apply('add-age', second.operations, { logged: true });

    const customers = (await repository.loadTables()).find(
      (table) => table.name === 'customers',
    );
    expect(customers?.version).toBe(2);
    expect(customers?.columns.map((column) => column.name)).toEqual([
      'id',
      'email',
      'age',
    ]);
    expect(await createStatement(dataSource, 'customers')).toMatch(
      /`age` int(?! NOT NULL)/,
    );
  });

  it('plans no operations once the registry matches the document', async () => {
    const first = planChangeset(
      customersDocument,
      await repository.loadTables(),
    );
    if (first.status !== 'planned') throw new Error('customers must plan');
    await engine.apply('create-customers', first.operations, { logged: true });

    const again = planChangeset(
      customersDocument,
      await repository.loadTables(),
    );

    expect(again).toEqual({ status: 'planned', operations: [] });
  });
});

async function dropEveryTable(dataSource: DataSource): Promise<void> {
  const names = await tableNames(dataSource);
  await dataSource.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const name of names) {
    await dataSource.query(`DROP TABLE IF EXISTS \`${name}\``);
  }
  await dataSource.query('SET FOREIGN_KEY_CHECKS = 1');
}

async function tableNames(dataSource: DataSource): Promise<string[]> {
  const rows: { table_name: string }[] = await dataSource.query(
    'SELECT TABLE_NAME AS table_name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()',
  );
  return rows.map((row) => row.table_name);
}

async function changesetStatus(
  dataSource: DataSource,
  name: string,
): Promise<string | undefined> {
  const rows: { status: string }[] = await dataSource.query(
    'SELECT status FROM changeset_log WHERE name = ?',
    [name],
  );
  return rows[0]?.status;
}

async function createStatement(
  dataSource: DataSource,
  table: string,
): Promise<string> {
  const rows: { 'Create Table': string }[] = await dataSource.query(
    `SHOW CREATE TABLE \`${table}\``,
  );
  return rows[0]?.['Create Table'] ?? '';
}
