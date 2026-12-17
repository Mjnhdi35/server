import type { RouteDescription } from './nest-metadata.js';
import { findRouteMismatches } from './runtime-sources.js';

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
