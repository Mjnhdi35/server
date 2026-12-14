import { linkRoutesToEntities } from './render-markdown.js';

const provider = (name: string, dependencies: string[]) => ({
  name,
  module: 'AnyModule',
  implementation: name,
  dependencies,
  metadata: {},
});

describe('linkRoutesToEntities', () => {
  it('links a route to the entities whose repositories it reaches', () => {
    const links = linkRoutesToEntities(
      [{ reaches: ['UsersService', 'UserRepository', 'DataSource'] }],
      [
        provider('UsersService', ['UserRepository']),
        provider('UserRepository', ['DataSource']),
      ],
      new Map([['UserRepository', 'User']]),
    );

    expect(links).toEqual([{ entities: ['User'], directDataSourceUsers: [] }]);
  });

  it('names the providers that use the DataSource directly, because metadata cannot tell which tables they touch', () => {
    const links = linkRoutesToEntities(
      [{ reaches: ['RecordsService', 'RecordsRepository', 'DataSource'] }],
      [
        provider('RecordsService', ['RecordsRepository']),
        provider('RecordsRepository', ['DataSource']),
      ],
      new Map([['UserRepository', 'User']]),
    );

    expect(links).toEqual([
      { entities: [], directDataSourceUsers: ['RecordsRepository'] },
    ]);
  });
});
