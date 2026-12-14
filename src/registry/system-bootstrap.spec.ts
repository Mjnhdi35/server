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

  it('describes the three system tables and marks each one as a system table', async () => {
    const document = await loadSystemDocument();

    expect(document.tables.map((table) => table.name).sort()).toEqual([
      'changeset_log',
      'column_registry',
      'table_registry',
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
  it('keeps the operations of a changeset as text and the DDL progress as an integer', async () => {
    const document = await loadSystemDocument();
    const log = document.tables.find((table) => table.name === 'changeset_log');
    const columns = Object.fromEntries(
      (log?.columns ?? []).map((column) => [column.name, column]),
    );

    expect(columns['operations']).toMatchObject({
      type: 'text',
      isRequired: true,
    });
    expect(columns['ddl_done']).toMatchObject({
      type: 'integer',
      isRequired: true,
    });
  });
});
