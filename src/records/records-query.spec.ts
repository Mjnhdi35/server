import type {
  StoredColumn,
  StoredTable,
} from '../registry/table-definition.js';
import { parseListQuery } from './records-query.js';

const column = (
  name: string,
  type: StoredColumn['type'],
  referencedTable?: string,
): StoredColumn => ({
  id: name,
  name,
  type,
  isRequired: false,
  isUnique: false,
  isPrimaryKey: name === 'id',
  isAutoIncrement: name === 'id',
  isHidden: name === 'secret',
  isReadonly: false,
  position: 0,
  ...(referencedTable === undefined
    ? {}
    : {
        references: {
          table: referencedTable,
          column: 'id',
          onDelete: 'cascade',
        },
      }),
});

const table = (name: string, columns: StoredColumn[]): StoredTable => ({
  id: name,
  name,
  description: null,
  isSystem: false,
  version: 1,
  columns,
});

const books = table('books', [
  column('id', 'bigint'),
  column('title', 'string'),
  column('pages', 'integer'),
  column('author_id', 'bigint', 'authors'),
  column('secret', 'string'),
]);
const authors = table('authors', [
  column('id', 'bigint'),
  column('name', 'string'),
]);
const schema = new Map([
  ['books', books],
  ['authors', authors],
]);
const parse = (raw: unknown) => parseListQuery(raw, books, schema);

describe('parseListQuery', () => {
  it('selects every column and one page when nothing is asked for', () => {
    expect(parse({})).toMatchObject({
      selection: {
        fields: books.columns.filter(({ name }) => name !== 'secret'),
        relations: [],
      },
      conditions: [],
      sort: [],
      limit: 20,
      offset: null,
      after: null,
    });
  });

  it('reads a plain filter as equality and typed operators as conditions', () => {
    const { conditions } = parse({
      filter: {
        title: 'Dune',
        pages: { gte: '100', in: '1,2' },
        author_id: { null: 'true' },
      },
    });

    expect(conditions).toEqual([
      { column: 'title', operator: 'eq', value: 'Dune' },
      { column: 'pages', operator: 'gte', value: 100 },
      { column: 'pages', operator: 'in', values: [1, 2] },
      { column: 'author_id', operator: 'null', isNull: true },
    ]);
  });

  it('sorts by several columns, with a minus for descending', () => {
    expect(parse({ sort: '-pages,title' }).sort).toEqual([
      { column: 'pages', direction: 'desc' },
      { column: 'title', direction: 'asc' },
    ]);
  });

  it('follows a reference with a dotted field', () => {
    const { selection } = parse({ fields: 'title,author_id.name' });

    expect(selection.fields.map(({ name }) => name)).toEqual([
      'title',
      'author_id',
    ]);
    expect(selection.relations).toEqual([
      {
        column: 'author_id',
        table: authors,
        fields: [authors.columns[1]],
      },
    ]);
  });

  it.each([
    ['an unknown query key', { order: 'title' }],
    ['a filter key that was not nested', { 'filter[title]': 'Dune' }],
    ['an unknown filter column', { filter: { colour: 'red' } }],
    ['an unknown operator', { filter: { title: { like: 'a' } } }],
    ['a value of the wrong type', { filter: { pages: 'many' } }],
    ['an unknown sort column', { sort: 'colour' }],
    ['an unknown field', { fields: 'colour' }],
    ['a dotted field on a plain column', { fields: 'title.name' }],
    ['a limit above the maximum', { limit: '500' }],
    ['a cursor together with a sort', { after: '1', sort: 'title' }],
    ['a cursor that is not an id of the table', { after: 'abc' }],
    ['a hidden field', { fields: 'secret' }],
    ['a filter on a hidden column', { filter: { secret: 'x' } }],
    ['a sort on a hidden column', { sort: 'secret' }],
  ])('rejects %s', (_, raw) => {
    expect(() => parse(raw)).toThrow(
      expect.objectContaining({ code: 'INVALID_QUERY', status: 422 }),
    );
  });
});
