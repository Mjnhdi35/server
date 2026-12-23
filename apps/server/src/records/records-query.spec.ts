import {
  NO_LIMITS,
  type StoredColumn,
  type StoredRelation,
  type StoredTable,
} from '../registry/table-definition.js';
import { parseListQuery, parseSelection } from './records-query.js';

const column = (
  name: string,
  type: StoredColumn['type'],
  isUnique = false,
): StoredColumn => ({
  id: name,
  name,
  type,
  isRequired: false,
  uniqueKey: isUnique ? name : null,
  isPrimaryKey: name === 'id',
  isAutoIncrement: name === 'id',
  isHidden: name === 'secret',
  isReadonly: false,
  position: 0,
  limits: NO_LIMITS,
  format: null,
  label: null,
});

const relation = (
  manyTable: string,
  manyColumn: string,
  oneTable: string,
  oneAlias: string | null,
): StoredRelation => ({
  id: `${manyTable}.${manyColumn}`,
  manyTable,
  manyColumn,
  oneTable,
  oneAlias,
  aliasId: oneAlias === null ? null : `${oneTable}.${oneAlias}`,
  onDelete: 'restrict',
});

const relations = [
  relation('books', 'author_id', 'authors', 'books'),
  relation('authors', 'country_id', 'countries', null),
  relation('biographies', 'author_id', 'authors', 'biography'),
];

const table = (name: string, columns: StoredColumn[]): StoredTable => ({
  id: name,
  name,
  description: null,
  displayName: null,
  softDeleteColumn: null,
  isSystem: false,
  version: 1,
  columns,
  relations: relations.filter(
    (candidate) => candidate.manyTable === name || candidate.oneTable === name,
  ),
});

const books = table('books', [
  column('id', 'bigint'),
  column('title', 'string'),
  column('pages', 'integer'),
  column('author_id', 'bigint'),
  column('secret', 'string'),
]);
const authors = table('authors', [
  column('id', 'bigint'),
  column('name', 'string'),
  column('country_id', 'bigint'),
]);
const countries = table('countries', [
  column('id', 'bigint'),
  column('name', 'string'),
]);
const biographies = table('biographies', [
  column('id', 'bigint'),
  column('author_id', 'bigint', true),
  column('body', 'text'),
]);
const schema = new Map([
  ['books', books],
  ['authors', authors],
  ['countries', countries],
  ['biographies', biographies],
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
        kind: 'manyToOne',
        field: 'author_id',
        table: authors,
        selection: { fields: [authors.columns[1]], relations: [] },
      },
    ]);
  });

  it('follows relations up to three levels, through aliases and references', () => {
    const { relations } = parseSelection(
      { fields: 'name,books.author_id.country_id.name' },
      authors,
      schema,
    );

    expect(relations).toMatchObject([
      {
        kind: 'oneToMany',
        field: 'books',
        table: books,
        column: 'author_id',
        isSingle: false,
        selection: {
          relations: [
            {
              kind: 'manyToOne',
              field: 'author_id',
              selection: {
                relations: [{ kind: 'manyToOne', field: 'country_id' }],
              },
            },
          ],
        },
      },
    ]);
  });

  it('rejects a path that follows more than three relations', () => {
    expect(() =>
      parseSelection(
        { fields: 'books.author_id.books.author_id.name' },
        authors,
        schema,
      ),
    ).toThrow(expect.objectContaining({ code: 'INVALID_QUERY', status: 422 }));
  });

  it('leaves aliases out of *, and reads only the ids for an alias without sub-fields', () => {
    expect(parseSelection({}, authors, schema).relations).toEqual([]);
    expect(
      parseSelection({ fields: '*,books' }, authors, schema).relations,
    ).toEqual([
      {
        kind: 'oneToMany',
        field: 'books',
        table: books,
        column: 'author_id',
        isSingle: false,
        selection: null,
      },
    ]);
  });

  it('reads one record for an alias whose foreign key is unique', () => {
    expect(
      parseSelection({ fields: 'biography.body' }, authors, schema).relations,
    ).toMatchObject([{ kind: 'oneToMany', isSingle: true }]);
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
    ['a dotted field through a hidden column', { fields: 'secret.name' }],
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
