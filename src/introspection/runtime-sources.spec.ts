import type { RouteDescription } from './nest-metadata.js';
import {
  findEntityMismatches,
  findRouteMismatches,
} from './runtime-sources.js';
import type {
  EntityColumnDescription,
  EntityDescription,
} from './typeorm-metadata.js';

const route: RouteDescription = {
  httpMethod: 'GET',
  path: '/books',
  module: null,
  controller: 'BooksController',
  handler: 'list',
  returnType: null,
  parameters: [],
  handlerMetadata: {},
  controllerMetadata: {},
  reaches: [],
};

const title: EntityColumnDescription = {
  property: 'title',
  column: 'title',
  type: 'varchar(255)',
  designType: null,
  primary: false,
  nullable: false,
  selectedByDefault: true,
  default: null,
  onUpdate: null,
  role: 'plain',
  hasTransformer: false,
};

const book: EntityDescription = {
  entity: 'Book',
  table: 'books',
  columns: [title],
  uniques: [],
  indexes: [],
  foreignKeys: [],
  relations: [],
  listeners: [],
};

const storedTitle = {
  tableName: 'books',
  columnName: 'title',
  columnType: 'varchar(255)',
  nullable: false,
};

describe('findRouteMismatches', () => {
  it('returns nothing when the metadata and Express agree', () => {
    expect(findRouteMismatches([route], ['GET /books'])).toEqual([]);
  });

  it('reports a route that only one side knows', () => {
    expect(findRouteMismatches([route], ['GET /authors'])).toEqual([
      'GET /books is in the metadata but not in Express',
      'GET /authors is in Express but not in the metadata',
    ]);
  });
});

describe('findEntityMismatches', () => {
  it('returns nothing when the entity and the table agree', () => {
    expect(findEntityMismatches([book], [storedTitle])).toEqual([]);
  });

  it('reports a missing column, an unknown column and a different type', () => {
    expect(
      findEntityMismatches([book], [{ ...storedTitle, columnName: 'name' }]),
    ).toEqual([
      'books.title is in the entity but not in the database',
      'books.name is in the database but not in the entity',
    ]);
    expect(
      findEntityMismatches([book], [{ ...storedTitle, columnType: 'text' }]),
    ).toHaveLength(1);
  });
});
