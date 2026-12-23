import { NO_LIMITS, type PlannedTable } from '../registry/table-definition.js';
import {
  buildRecordSchema,
  columnInput,
  parseFilterValue,
  readRecordRow,
} from './record-codec.js';

const books: PlannedTable = {
  name: 'books',
  description: null,
  isSystem: false,
  displayName: null,
  softDeleteColumn: null,
  columns: [
    {
      name: 'id',
      type: 'bigint',
      isRequired: true,
      uniqueKey: null,
      isPrimaryKey: true,
      isAutoIncrement: true,
      isHidden: false,
      isReadonly: false,
      position: 1,
      limits: NO_LIMITS,
      format: null,
      label: null,
    },
    {
      name: 'title',
      type: 'string',
      isRequired: true,
      uniqueKey: null,
      isPrimaryKey: false,
      isAutoIncrement: false,
      isHidden: false,
      isReadonly: false,
      position: 2,
      limits: NO_LIMITS,
      format: null,
      label: null,
    },
    {
      name: 'pages',
      type: 'integer',
      isRequired: false,
      uniqueKey: null,
      isPrimaryKey: false,
      isAutoIncrement: false,
      isHidden: false,
      isReadonly: false,
      position: 3,
      limits: NO_LIMITS,
      format: null,
      label: null,
    },
    {
      name: 'owner_id',
      type: 'bigint',
      isRequired: false,
      uniqueKey: null,
      isPrimaryKey: false,
      isAutoIncrement: false,
      isHidden: false,
      isReadonly: false,
      position: 4,
      limits: NO_LIMITS,
      format: null,
      label: null,
    },
    {
      name: 'published',
      type: 'boolean',
      isRequired: false,
      uniqueKey: null,
      isPrimaryKey: false,
      isAutoIncrement: false,
      isHidden: false,
      isReadonly: false,
      position: 5,
      limits: NO_LIMITS,
      format: null,
      label: null,
    },
  ],
};

describe('buildRecordSchema for create', () => {
  const schema = buildRecordSchema(books, 'create');

  it('accepts a record that has every required field and valid optional ones', () => {
    const result = schema.safeParse({
      title: 'Dune',
      pages: 412,
      owner_id: '9007199254740993',
      published: true,
    });

    expect(result.success).toBe(true);
  });

  it('rejects a record without a required field', () => {
    expect(schema.safeParse({ pages: 1 }).success).toBe(false);
  });

  it('rejects a field the table does not have', () => {
    expect(schema.safeParse({ title: 'Dune', colour: 'red' }).success).toBe(
      false,
    );
  });

  it('accepts a bigint sent as a JSON number', () => {
    expect(schema.parse({ title: 'Dune', owner_id: 3 })).toMatchObject({
      owner_id: '3',
    });
  });

  it('rejects a bigint number above 2^53, where precision is lost', () => {
    expect(
      schema.safeParse({ title: 'Dune', owner_id: Number.MAX_SAFE_INTEGER + 1 })
        .success,
    ).toBe(false);
  });

  it('rejects an integer outside the signed 32-bit range', () => {
    expect(
      schema.safeParse({ title: 'Dune', pages: 3_000_000_000 }).success,
    ).toBe(false);
  });

  it('accepts null for an optional column and rejects null for a required one', () => {
    expect(schema.safeParse({ title: 'Dune', pages: null }).success).toBe(true);
    expect(schema.safeParse({ title: null }).success).toBe(false);
  });

  it('rejects the auto-increment id, which the database assigns', () => {
    expect(schema.safeParse({ id: '1', title: 'Dune' }).success).toBe(false);
  });

  it('rejects a bigint above the unsigned 64-bit maximum', () => {
    expect(
      schema.safeParse({ title: 'Dune', owner_id: '18446744073709551616' })
        .success,
    ).toBe(false);
  });
});

describe('buildRecordSchema for update', () => {
  it('accepts a partial record', () => {
    const schema = buildRecordSchema(books, 'update');

    expect(schema.safeParse({ pages: 10 }).success).toBe(true);
    expect(schema.safeParse({}).success).toBe(true);
  });
});

describe('readRecordRow', () => {
  it('turns tinyint flags into booleans and keeps bigint values as strings', () => {
    const row = readRecordRow(books.columns, {
      id: 7,
      title: 'Dune',
      pages: 412,
      owner_id: '9007199254740993',
      published: 1,
    });

    expect(row).toEqual({
      id: '7',
      title: 'Dune',
      pages: 412,
      owner_id: '9007199254740993',
      published: true,
    });
  });

  it('keeps nulls as null', () => {
    const row = readRecordRow(books.columns, {
      id: 1,
      title: 'Dune',
      pages: null,
      owner_id: null,
      published: null,
    });

    expect(row).toMatchObject({ pages: null, owner_id: null, published: null });
  });

  it('throws when the database returns a value that does not match the column type', () => {
    expect(() =>
      readRecordRow(books.columns, {
        id: 1,
        title: 'Dune',
        pages: 'many',
        owner_id: null,
        published: 0,
      }),
    ).toThrow();
  });
});

describe('parseFilterValue', () => {
  it('parses a value according to the column type', () => {
    const published = books.columns[4];
    const pages = books.columns[2];
    const ownerId = books.columns[3];
    if (!published || !pages || !ownerId) throw new Error('missing column');

    expect(parseFilterValue(published, 'true')).toBe(true);
    expect(parseFilterValue(pages, '-12')).toBe(-12);
    expect(parseFilterValue(ownerId, '42')).toBe('42');
  });

  it('returns undefined for a value that does not fit the column type', () => {
    const pages = books.columns[2];
    if (!pages) throw new Error('missing column');

    expect(parseFilterValue(pages, 'many')).toBeUndefined();
  });
});

describe('a table with a uuid key, a hidden and a read-only column', () => {
  const flags = { uniqueKey: null, isAutoIncrement: false } as const;
  const accounts: PlannedTable = {
    name: 'accounts',
    description: null,
    isSystem: false,
    displayName: null,
    softDeleteColumn: null,
    columns: [
      {
        ...flags,
        name: 'id',
        type: 'uuid',
        isRequired: true,
        isPrimaryKey: true,
        isHidden: false,
        isReadonly: false,
        position: 0,
        limits: NO_LIMITS,
        format: null,
        label: null,
      },
      {
        ...flags,
        name: 'email',
        type: 'string',
        isRequired: true,
        isPrimaryKey: false,
        isHidden: false,
        isReadonly: false,
        position: 1,
        limits: NO_LIMITS,
        format: null,
        label: null,
      },
      {
        ...flags,
        name: 'password_hash',
        type: 'string',
        isRequired: false,
        isPrimaryKey: false,
        isHidden: true,
        isReadonly: false,
        position: 2,
        limits: NO_LIMITS,
        format: null,
        label: null,
      },
      {
        ...flags,
        name: 'created_at',
        type: 'datetime',
        isRequired: true,
        isPrimaryKey: false,
        isHidden: false,
        isReadonly: true,
        position: 3,
        limits: NO_LIMITS,
        format: null,
        label: null,
      },
    ],
  };
  const id = '01936f5e-8a3b-7c4d-9e5f-0a1b2c3d4e5f';

  it('accepts only the columns a client may write', () => {
    const schema = buildRecordSchema(accounts, 'create');

    expect(schema.safeParse({ email: 'a@b.c' }).success).toBe(true);
    expect(schema.safeParse({ email: 'a@b.c', id }).success).toBe(false);
    expect(
      schema.safeParse({ email: 'a@b.c', password_hash: 'x' }).success,
    ).toBe(false);
    expect(
      schema.safeParse({ email: 'a@b.c', created_at: '2026-12-16T00:00:00Z' })
        .success,
    ).toBe(false);
  });

  it('never reads a hidden column', () => {
    const row = readRecordRow(accounts.columns, {
      id: Buffer.from(id.replaceAll('-', ''), 'hex'),
      email: 'a@b.c',
      password_hash: 'secret',
      created_at: new Date('2026-12-16T00:00:00Z'),
    });

    expect(row).toEqual({
      id,
      email: 'a@b.c',
      created_at: '2026-12-16T00:00:00.000Z',
    });
  });
});

describe('values checked against the limits of their column (ADR-0011)', () => {
  const base = {
    name: 'value',
    isRequired: true,
    uniqueKey: null,
    isPrimaryKey: false,
    isAutoIncrement: false,
    isHidden: false,
    isReadonly: false,
    position: 1,
    format: null,
    label: null,
  } as const;

  it('refuses a string longer than the column, counting characters', () => {
    const input = columnInput({
      ...base,
      type: 'string',
      limits: { ...NO_LIMITS, maxLength: 3 },
    });

    expect(input.safeParse('😀😀😀').success).toBe(true);
    expect(input.safeParse('abcd').success).toBe(false);
  });

  it('refuses a decimal with more places or digits than the column holds', () => {
    const input = columnInput({
      ...base,
      type: 'decimal',
      limits: { ...NO_LIMITS, precision: 5, scale: 2 },
    });

    expect(input.safeParse('123.45').data).toBe('123.45');
    expect(input.safeParse(12.5).data).toBe('12.5');
    expect(input.safeParse('1.239').success).toBe(false);
    expect(input.safeParse('1234.5').success).toBe(false);
    expect(input.safeParse('abc').success).toBe(false);
  });

  it('refuses a value outside the values of an enum column', () => {
    const input = columnInput({
      ...base,
      type: 'enum',
      limits: { ...NO_LIMITS, enumValues: ['active', 'archived'] },
    });

    expect(input.safeParse('active').success).toBe(true);
    expect(input.safeParse('banana').success).toBe(false);
  });

  it('trims, lower-cases and checks an email', () => {
    const input = columnInput({
      ...base,
      type: 'string',
      limits: NO_LIMITS,
      format: 'email',
    });

    expect(input.safeParse(' Ann@X.io ').data).toBe('ann@x.io');
    expect(input.safeParse('not an email').success).toBe(false);
  });
});
