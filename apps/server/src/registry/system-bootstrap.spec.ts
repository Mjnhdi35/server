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

    expect(document.format).toBe(5);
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

  it('relates column_registry.table_id to table_registry, read back as columns', async () => {
    const document = await loadSystemDocument();

    expect(document.relations).toContainEqual({
      manyTable: 'column_registry',
      manyColumn: 'table_id',
      oneTable: 'table_registry',
      oneAlias: 'columns',
      onDelete: 'cascade',
    });
  });

  it('puts table_id and name of column_registry in one unique set', async () => {
    const columns = findTable(
      await loadSystemDocument(),
      'column_registry',
    ).columns;

    expect(
      columns
        .filter((column) => column.uniqueKey === 'table_id_name')
        .map((column) => column.name),
    ).toEqual(['table_id', 'name']);
  });

  it('stores the field kind, unique set and relation of every column in column_registry', async () => {
    const document = await loadSystemDocument();
    const names = findTable(document, 'column_registry').columns.map(
      (column) => column.name,
    );

    expect(names).toEqual(
      expect.arrayContaining([
        'kind',
        'unique_key',
        'references_table_id',
        'on_delete',
        'inverse_of_column_id',
      ]),
    );
    expect(names).not.toContain('is_primary_key');
    expect(names).not.toContain('is_unique');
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
      ['status', 'string'],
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
