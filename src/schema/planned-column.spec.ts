import type { DatabaseColumn } from '../registry/database-columns.js';
import { idColumn, planColumn } from './planned-column.js';

const column = (facts: Partial<DatabaseColumn>): DatabaseColumn => ({
  dataType: 'varchar',
  columnType: 'varchar(64)',
  isNullable: true,
  hasDefault: false,
  isAutoIncrement: false,
  maxLength: 64,
  precision: null,
  scale: null,
  ...facts,
});

const input = {
  name: 'sku',
  type: 'string',
  isRequired: false,
  uniqueKey: null,
  isHidden: false,
  isReadonly: false,
  format: null,
  label: null,
} as const;

describe('idColumn', () => {
  it('makes a bigint key auto-increment and a uuid key not', () => {
    const bigint = new Map([
      [
        'id',
        column({
          dataType: 'bigint',
          columnType: 'bigint unsigned',
          isNullable: false,
          isAutoIncrement: true,
          maxLength: null,
        }),
      ],
    ]);
    const uuid = new Map([
      [
        'id',
        column({
          dataType: 'binary',
          columnType: 'binary(16)',
          isNullable: false,
          maxLength: 16,
        }),
      ],
    ]);

    expect(idColumn('books', 'bigint', bigint)).toMatchObject({
      isAutoIncrement: true,
    });
    expect(idColumn('books', 'uuid', uuid)).toMatchObject({
      type: 'uuid',
      isAutoIncrement: false,
    });
  });
});

describe('planColumn', () => {
  it('stores the length of a varchar column', () => {
    const planned = planColumn(
      'products',
      input,
      1,
      new Map([['sku', column({})]]),
    );

    expect(planned.limits).toEqual({
      maxLength: 64,
      precision: null,
      scale: null,
      enumValues: null,
    });
  });

  it('stores the precision and scale of a decimal column', () => {
    const planned = planColumn(
      'products',
      { ...input, name: 'price', type: 'decimal' },
      1,
      new Map([
        [
          'price',
          column({
            dataType: 'decimal',
            columnType: 'decimal(12,2)',
            maxLength: null,
            precision: 12,
            scale: 2,
          }),
        ],
      ]),
    );

    expect(planned.limits).toMatchObject({ precision: 12, scale: 2 });
  });

  it('stores the values of an enum column, a doubled quote read as one', () => {
    const planned = planColumn(
      'products',
      { ...input, name: 'status', type: 'enum' },
      1,
      new Map([
        [
          'status',
          column({
            dataType: 'enum',
            columnType: "enum('active','it''s off')",
            maxLength: 8,
          }),
        ],
      ]),
    );

    expect(planned.limits.enumValues).toEqual(['active', "it's off"]);
  });

  it('refuses a type that does not fit the database column', () => {
    expect(() =>
      planColumn(
        'products',
        { ...input, type: 'boolean' },
        1,
        new Map([['sku', column({})]]),
      ),
    ).toThrow(expect.objectContaining({ code: 'COLUMN_TYPE_MISMATCH' }));
  });

  it('refuses an optional column that the database requires', () => {
    expect(() =>
      planColumn(
        'products',
        input,
        1,
        new Map([['sku', column({ isNullable: false })]]),
      ),
    ).toThrow(expect.objectContaining({ code: 'COLUMN_MUST_BE_REQUIRED' }));
  });

  it('refuses a read-only column that the database requires without a default', () => {
    expect(() =>
      planColumn(
        'products',
        { ...input, isReadonly: true, isRequired: true },
        1,
        new Map([['sku', column({ isNullable: false })]]),
      ),
    ).toThrow(expect.objectContaining({ code: 'COLUMN_NEEDS_DEFAULT' }));
  });

  it('refuses a column that the database does not have', () => {
    expect(() => planColumn('products', input, 1, new Map())).toThrow(
      expect.objectContaining({ code: 'COLUMN_NOT_IN_DATABASE' }),
    );
  });
});
