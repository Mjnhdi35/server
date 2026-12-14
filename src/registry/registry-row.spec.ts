import {
  columnInsertValues,
  columnRowSchema,
  flagToDatabase,
  tableInsertValues,
  tableRowSchema,
  toPlannedColumn,
  toRegisteredTable,
} from './registry-row.js';

const validTableRow = {
  id: '3',
  name: 'customers',
  description: null,
  is_system: 0,
  version: 1,
};

const validColumnRow = {
  table_name: 'customers',
  name: 'email',
  column_type: 'string',
  is_required: 1,
  is_unique: 1,
  is_primary_key: 0,
  is_auto_increment: 0,
  reference_table: null,
  reference_column: null,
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
    });

    expect(row).toMatchObject({
      isRequired: true,
      isUnique: true,
      isPrimaryKey: true,
      isAutoIncrement: true,
    });
  });

  it('rejects a column type outside the logical types', () => {
    expect(() =>
      columnRowSchema.parse({ ...validColumnRow, column_type: 'float' }),
    ).toThrow();
  });

  it('rejects a reference table without a reference column', () => {
    expect(() =>
      columnRowSchema.parse({ ...validColumnRow, reference_table: 'accounts' }),
    ).toThrow();
  });
});

describe('flagToDatabase', () => {
  it('stores true as 1 and false as 0', () => {
    expect([flagToDatabase(true), flagToDatabase(false)]).toEqual([1, 0]);
  });
});

describe('toPlannedColumn', () => {
  it('omits references when the row has no reference', () => {
    const column = toPlannedColumn(columnRowSchema.parse(validColumnRow));

    expect(column).not.toHaveProperty('references');
  });

  it('maps a reference to a cascading delete', () => {
    const column = toPlannedColumn(
      columnRowSchema.parse({
        ...validColumnRow,
        name: 'owner_id',
        column_type: 'bigint',
        reference_table: 'accounts',
        reference_column: 'id',
      }),
    );

    expect(column.references).toEqual({
      table: 'accounts',
      column: 'id',
      onDelete: 'cascade',
    });
  });
});

describe('toRegisteredTable', () => {
  it('attaches the columns of the table in the order given', () => {
    const table = toRegisteredTable(tableRowSchema.parse(validTableRow), [
      columnRowSchema.parse({ ...validColumnRow, position: 1 }),
      columnRowSchema.parse({
        ...validColumnRow,
        name: 'age',
        column_type: 'integer',
        position: 2,
      }),
    ]);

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

describe('tableInsertValues', () => {
  it('returns the values in the column order of table_registry', () => {
    const values = tableInsertValues({
      name: 'orders',
      description: 'Orders',
      isSystem: true,
      version: 1,
    });

    expect(values).toEqual(['orders', 'Orders', 1, 1]);
  });
});

describe('columnInsertValues', () => {
  it('returns the table name first and the flags as 0 or 1', () => {
    const values = columnInsertValues('customers', {
      name: 'email',
      type: 'string',
      isRequired: true,
      isUnique: false,
      isPrimaryKey: false,
      isAutoIncrement: false,
      position: 1,
    });

    expect(values).toEqual([
      'customers',
      'email',
      'string',
      1,
      0,
      0,
      0,
      null,
      null,
      1,
    ]);
  });
});
