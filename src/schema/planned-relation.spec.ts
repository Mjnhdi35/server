import type {
  PlannedRelation,
  StoredColumn,
  StoredRelation,
  StoredTable,
} from '../registry/table-definition.js';
import { idColumn } from './planned-column.js';
import { planAlias, planRelation } from './planned-relation.js';

const column = (name: string, type: StoredColumn['type']): StoredColumn => ({
  ...idColumn('bigint'),
  id: name,
  name,
  type,
  isPrimaryKey: false,
  isAutoIncrement: false,
  position: 1,
});

const existing: StoredRelation = {
  id: '7',
  manyTable: 'reviews',
  manyColumn: 'book_id',
  oneTable: 'books',
  oneAlias: 'reviews',
};

const table = (
  name: string,
  keyType: 'bigint' | 'uuid',
  columns: StoredColumn[],
  isSystem = false,
): StoredTable => ({
  id: name,
  name,
  description: null,
  isSystem,
  version: 1,
  columns: [{ ...idColumn(keyType), id: `${name}-id` }, ...columns],
  relations: [existing].filter(
    (relation) => relation.manyTable === name || relation.oneTable === name,
  ),
});

const schema = new Map([
  ['authors', table('authors', 'uuid', [column('name', 'string')])],
  [
    'books',
    table('books', 'bigint', [
      column('author_id', 'uuid'),
      column('title', 'string'),
      column('editor_id', 'bigint'),
    ]),
  ],
  ['reviews', table('reviews', 'bigint', [column('book_id', 'bigint')])],
  ['users', table('users', 'uuid', [column('invited_by', 'uuid')], true)],
]);

const relation = (overrides: Partial<PlannedRelation>): PlannedRelation => ({
  manyTable: 'books',
  manyColumn: 'author_id',
  oneTable: 'authors',
  oneAlias: 'books',
  ...overrides,
});

describe('planRelation', () => {
  it('accepts a foreign key column of the type of the target key', () => {
    expect(planRelation(schema, relation({}))).toEqual(relation({}));
  });

  it.each([
    ['an unregistered table', { manyTable: 'shelves' }, 'TABLE_NOT_FOUND'],
    ['an unregistered target', { oneTable: 'shelves' }, 'TABLE_NOT_FOUND'],
    [
      'a system table',
      { manyTable: 'users', manyColumn: 'invited_by', oneTable: 'users' },
      'SYSTEM_TABLE',
    ],
    ['an unregistered column', { manyColumn: 'shelf_id' }, 'COLUMN_NOT_FOUND'],
    ['the primary key', { manyColumn: 'id' }, 'COLUMN_NOT_FOUND'],
    [
      'a column that already has a relation',
      {
        manyTable: 'reviews',
        manyColumn: 'book_id',
        oneTable: 'books',
        oneAlias: null,
      },
      'DUPLICATE_RECORD',
    ],
    [
      'a column of another type than the target key',
      { manyColumn: 'editor_id' },
      'INVALID_RECORD',
    ],
    [
      'an alias that is a column of the target',
      { oneAlias: 'name' },
      'INVALID_RECORD',
    ],
    [
      'an alias that the target already has',
      { manyColumn: 'editor_id', oneTable: 'books', oneAlias: 'reviews' },
      'DUPLICATE_RECORD',
    ],
  ] as const)('rejects %s', (_, overrides, code) => {
    expect(() => planRelation(schema, relation(overrides))).toThrow(
      expect.objectContaining({ code }),
    );
  });
});

describe('planAlias', () => {
  it('lets a relation keep its own alias or drop it', () => {
    expect(() => planAlias(schema, existing, 'reviews')).not.toThrow();
    expect(() => planAlias(schema, existing, null)).not.toThrow();
  });

  it('rejects an alias that is a column of the target', () => {
    expect(() => planAlias(schema, existing, 'title')).toThrow(
      expect.objectContaining({ code: 'INVALID_RECORD' }),
    );
  });
});
