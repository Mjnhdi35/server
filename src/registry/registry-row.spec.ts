import {
  fieldRowSchema,
  schemaFromRows,
  tableRowSchema,
} from './registry-row.js';

const tableRow = (id: string, name: string, primaryColumnId: string | null) =>
  tableRowSchema.parse({
    id,
    name,
    description: null,
    is_system: 0,
    version: 1,
    primary_column_id: primaryColumnId,
    label: null,
    soft_delete_column_id: null,
  });

const columnRow = (
  id: string,
  tableName: string,
  name: string,
  overrides: Record<string, unknown> = {},
) =>
  fieldRowSchema.parse({
    id,
    table_name: tableName,
    name,
    kind: 'column',
    column_type: 'bigint',
    is_required: 1,
    is_auto_increment: 0,
    is_hidden: 0,
    is_readonly: 0,
    unique_key: null,
    references_table_id: null,
    on_delete: null,
    position: Number(id),
    max_length: null,
    numeric_precision: null,
    numeric_scale: null,
    enum_values: null,
    format: null,
    label: null,
    ...overrides,
  });

const aliasRow = (
  id: string,
  tableName: string,
  name: string,
  inverseOfColumnId: string,
) =>
  fieldRowSchema.parse({
    id,
    table_name: tableName,
    name,
    kind: 'alias',
    column_type: null,
    inverse_of_column_id: inverseOfColumnId,
    position: Number(id),
    label: null,
  });

describe('tableRowSchema', () => {
  it('reads is_system as a boolean and keeps a null description', () => {
    expect(tableRow('3', 'customers', '9')).toEqual({
      id: '3',
      name: 'customers',
      description: null,
      isSystem: false,
      version: 1,
      primaryColumnId: '9',
      label: null,
      softDeleteColumnId: null,
    });
  });

  it('rejects a flag value other than 0 or 1', () => {
    expect(() =>
      tableRowSchema.parse({
        id: 1,
        name: 'customers',
        description: null,
        is_system: 2,
        version: 1,
        primary_column_id: null,
        label: null,
        soft_delete_column_id: null,
      }),
    ).toThrow();
  });
});

describe('fieldRowSchema', () => {
  it('reads the flags of a column as booleans', () => {
    expect(
      columnRow('9', 'customers', 'email', { is_hidden: 1 }),
    ).toMatchObject({
      kind: 'column',
      isRequired: true,
      isHidden: true,
      isReadonly: false,
    });
  });

  it('rejects a column without a logical type', () => {
    expect(() =>
      columnRow('9', 'customers', 'email', { column_type: null }),
    ).toThrow();
  });

  it('rejects an alias that points to no column', () => {
    expect(() =>
      fieldRowSchema.parse({
        id: 9,
        table_name: 'customers',
        name: 'orders',
        kind: 'alias',
        inverse_of_column_id: null,
        position: 3,
      }),
    ).toThrow();
  });
});

describe('schemaFromRows', () => {
  const schema = schemaFromRows(
    [tableRow('1', 'customers', '10'), tableRow('2', 'orders', '20')],
    [
      columnRow('10', 'customers', 'id'),
      columnRow('11', 'customers', 'email', {
        column_type: 'string',
        unique_key: 'email',
      }),
      columnRow('20', 'orders', 'id'),
      columnRow('21', 'orders', 'customer_id', {
        references_table_id: '1',
        on_delete: 'cascade',
      }),
      aliasRow('12', 'customers', 'orders', '21'),
    ],
  );

  it('marks the column that the table names as its primary key', () => {
    expect(
      schema
        .get('customers')
        ?.columns.map((column) => [column.name, column.isPrimaryKey]),
    ).toEqual([
      ['id', true],
      ['email', false],
    ]);
  });

  it('turns a foreign key column and its alias into one relation on both tables', () => {
    const relation = {
      id: '21',
      manyTable: 'orders',
      manyColumn: 'customer_id',
      oneTable: 'customers',
      oneAlias: 'orders',
      aliasId: '12',
      onDelete: 'cascade',
    };

    expect(schema.get('orders')?.relations).toEqual([relation]);
    expect(schema.get('customers')?.relations).toEqual([relation]);
  });

  it('rejects a relation without a delete rule', () => {
    expect(() =>
      schemaFromRows(
        [tableRow('1', 'customers', null)],
        [
          columnRow('5', 'customers', 'parent_id', {
            references_table_id: '1',
          }),
        ],
      ),
    ).toThrow('customers.parent_id has an incomplete relation');
  });
});
