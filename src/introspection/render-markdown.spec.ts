import { renderMarkdown } from './render-markdown.js';

const noEnhancers = { guards: [], interceptors: [], pipes: [], filters: [] };

describe('renderMarkdown', () => {
  it('lists every table with its columns, grouped by table', () => {
    const markdown = renderMarkdown({
      globalEnhancers: noEnhancers,
      routeMismatches: [],
      routes: [],
      databaseColumns: [
        {
          tableName: 'roles',
          columnName: 'id',
          columnType: 'binary(16)',
          nullable: false,
        },
        {
          tableName: 'roles',
          columnName: 'name',
          columnType: 'varchar(64)',
          nullable: false,
        },
        {
          tableName: 'users',
          columnName: 'id',
          columnType: 'binary(16)',
          nullable: false,
        },
      ],
    });

    expect(markdown).toContain(
      '- `roles`: `id` binary(16), `name` varchar(64)',
    );
    expect(markdown).toContain('- `users`: `id` binary(16)');
    expect(markdown).toContain('None. Routes match the Express router.');
  });

  it('lists each route mismatch', () => {
    const markdown = renderMarkdown({
      globalEnhancers: noEnhancers,
      routeMismatches: ['GET /books is in the metadata but not in Express'],
      routes: [],
      databaseColumns: [],
    });

    expect(markdown).toContain(
      '- GET /books is in the metadata but not in Express',
    );
  });
});
