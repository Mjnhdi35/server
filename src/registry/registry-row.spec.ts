import {
  columnRowSchema,
  relationRowSchema,
  tableRowSchema,
  toStoredTable,
} from './registry-row.js';

const validTableRow = {
  id: '3',
  name: 'customers',
  description: null,
  is_system: 0,
  version: 1,
};

const validColumnRow = {
  id: '9',
  table_name: 'customers',
  name: 'email',
  column_type: 'string',
  is_required: 1,
  is_unique: 1,
  is_primary_key: 0,
  is_auto_increment: 0,
  is_hidden: 0,
  is_readonly: 0,
  position: 1,
};

describe('tableRowSchema', () => {
  it('reads is_system as a boolean and keeps a null description', () => {
    const row = tableRowSchema.parse({ ...validTableRow, is_system: 1 });

    expect(row).toEqual({
      id: '3',
      name: 'customers',
      description: null,
      isSystem: true,
      version: 1,
    });
  });

  it('rejects a flag value other than 0 or 1', () => {
    expect(() =>
      tableRowSchema.parse({ ...validTableRow, is_system: 2 }),
    ).toThrow();
  });

  it('rejects a version that is not an integer', () => {
    expect(() =>
      tableRowSchema.parse({ ...validTableRow, version: 1.5 }),
    ).toThrow();
  });
});

describe('columnRowSchema', () => {
  it('reads every flag as a boolean', () => {
    const row = columnRowSchema.parse({
      ...validColumnRow,
      is_primary_key: 1,
      is_auto_increment: 1,
      is_hidden: 1,
    });

    expect(row).toMatchObject({
      isRequired: true,
      isUnique: true,
      isPrimaryKey: true,
      isAutoIncrement: true,
      isHidden: true,
      isReadonly: false,
    });
  });

  it('rejects a column type outside the logical types', () => {
    expect(() =>
      columnRowSchema.parse({ ...validColumnRow, column_type: 'float' }),
    ).toThrow();
  });
});

describe('relationRowSchema', () => {
  it('reads a row of relation_registry, with a null alias', () => {
    expect(
      relationRowSchema.parse({
        id: 4,
        many_table: 'orders',
        many_column: 'customer_id',
        one_table: 'customers',
        one_alias: null,
      }),
    ).toEqual({
      id: '4',
      manyTable: 'orders',
      manyColumn: 'customer_id',
      oneTable: 'customers',
      oneAlias: null,
    });
  });
});

describe('toStoredTable', () => {
  it('attaches the columns of the table in the order given', () => {
    const table = toStoredTable(
      tableRowSchema.parse(validTableRow),
      [
        columnRowSchema.parse({ ...validColumnRow, position: 1 }),
        columnRowSchema.parse({
          ...validColumnRow,
          name: 'age',
          column_type: 'integer',
          position: 2,
        }),
      ],
      [],
    );

    expect(table.columns.map((column) => column.name)).toEqual([
      'email',
      'age',
    ]);
    expect(table).toMatchObject({
      name: 'customers',
      isSystem: false,
      version: 1,
    });
  });
});

describe('toStoredTable relations', () => {
  it('keeps the relations that start or end at the table', () => {
    const relation = (id: string, manyTable: string, oneTable: string) => ({
      id,
      manyTable,
      manyColumn: 'x_id',
      oneTable,
      oneAlias: null,
    });

    const table = toStoredTable(
      tableRowSchema.parse(validTableRow),
      [],
      [
        relation('1', 'orders', 'customers'),
        relation('2', 'customers', 'regions'),
        relation('3', 'orders', 'products'),
      ],
    );

    expect(table.relations.map(({ id }) => id)).toEqual(['1', '2']);
  });
});
