import { readFile } from 'node:fs/promises';
import {
  bootstrapDocumentSchema,
  type BootstrapDocument,
} from './bootstrap-document.schema.js';

async function loadSystemDocument(): Promise<BootstrapDocument> {
  const text = await readFile(
    new URL('./bootstrap/system-tables.json', import.meta.url),
    'utf8',
  );
  const parsed = bootstrapDocumentSchema.safeParse(JSON.parse(text));
  if (!parsed.success) {
    throw new Error(parsed.error.message);
  }
  return parsed.data;
}

function findTable(document: BootstrapDocument, name: string) {
  const table = document.tables.find((candidate) => candidate.name === name);
  if (!table) throw new Error(`missing table ${name}`);
  return table;
}

describe('system bootstrap document', () => {
  it('is a valid bootstrap document', async () => {
    const document = await loadSystemDocument();

    expect(document.format).toBe(1);
  });

  it('describes the registry and auth tables and marks each one as a system table', async () => {
    const document = await loadSystemDocument();

    expect(document.tables.map((table) => table.name).sort()).toEqual([
      'changeset_log',
      'column_registry',
      'roles',
      'table_permissions',
      'table_registry',
      'user_roles',
      'users',
    ]);
    expect(document.tables.every((table) => table.isSystem)).toBe(true);
  });

  it('gives table_registry an auto increment bigint primary key', async () => {
    const document = await loadSystemDocument();

    expect(
      findTable(document, 'table_registry').columns.find(
        (column) => column.name === 'id',
      ),
    ).toMatchObject({
      type: 'bigint',
      isPrimaryKey: true,
      isAutoIncrement: true,
    });
  });

  it('references table_registry.id from column_registry.table_id with cascade', async () => {
    const document = await loadSystemDocument();

    expect(
      findTable(document, 'column_registry').columns.find(
        (column) => column.name === 'table_id',
      ),
    ).toMatchObject({
      references: {
        table: 'table_registry',
        column: 'id',
        onDelete: 'cascade',
      },
    });
  });

  it('declares the unique keys of column_registry on (table_id, name) and (table_id, position)', async () => {
    const document = await loadSystemDocument();

    expect(findTable(document, 'column_registry').uniqueConstraints).toEqual([
      ['table_id', 'name'],
      ['table_id', 'position'],
    ]);
  });

  it('stores the key and reference columns of every column in column_registry', async () => {
    const document = await loadSystemDocument();
    const names = findTable(document, 'column_registry').columns.map(
      (column) => column.name,
    );

    expect(names).toEqual(
      expect.arrayContaining([
        'is_primary_key',
        'is_auto_increment',
        'reference_table',
        'reference_column',
      ]),
    );
  });
});

describe('changeset_log in the bootstrap', () => {
  it('keeps the name of each change and its operations as text', async () => {
    const document = await loadSystemDocument();
    const log = findTable(document, 'changeset_log');

    expect(log.columns.map((column) => [column.name, column.type])).toEqual([
      ['id', 'bigint'],
      ['name', 'string'],
      ['operations', 'text'],
    ]);
  });

  it('hides the password hash and keeps the timestamps of users read-only', async () => {
    const columns = findTable(await loadSystemDocument(), 'users').columns;
    const flagsOf = (name: string) =>
      columns.find((column) => column.name === name);

    expect(flagsOf('id')).toMatchObject({
      type: 'uuid',
      isAutoIncrement: false,
    });
    expect(flagsOf('password_hash')).toMatchObject({ isHidden: true });
    expect(flagsOf('created_at')).toMatchObject({
      type: 'datetime',
      isReadonly: true,
    });
  });
});
