import { randomUUIDv7 } from 'node:crypto';
import {
  MIGRATIONS,
  migrationSource,
} from '../../src/database/migrations/index.js';
import { uuidToBinary } from '../../src/database/schema-columns.js';
import {
  connectRegistry,
  disconnect,
  dropEveryTable,
  tableNames,
  type RegistryTestContext,
} from '../registry/support/registry-database.js';

const config = { migrationSource };
const KNEX_TABLES = ['knex_migrations', 'knex_migrations_lock'];
const AUTH_MIGRATION = '20261216000300-auth-tables-for-registry';

describe('migrations (integration)', () => {
  let context: RegistryTestContext;

  beforeAll(async () => {
    context = await connectRegistry();
  });

  afterAll(async () => {
    await dropEveryTable(context.knex);
    await disconnect(context);
  });

  beforeEach(async () => {
    await dropEveryTable(context.knex);
  });

  const migrateUpTo = async (name: string): Promise<void> => {
    for (const migration of MIGRATIONS.keys()) {
      if (migration === name) {
        return;
      }
      await context.knex.migrate.up(config);
    }
  };

  const grantsOf = (role: string) =>
    context
      .knex('table_permissions as p')
      .join('roles as r', 'r.id', 'p.role_id')
      .where('r.name', role)
      .orderBy(['p.table_name', 'p.action'])
      .select('p.table_name as table', 'p.action as action');

  it('creates the application and registry tables on an empty database', async () => {
    await context.knex.migrate.latest(config);

    expect(await tableNames(context.knex)).toEqual([
      'changeset_log',
      'column_registry',
      ...KNEX_TABLES,
      'roles',
      'table_permissions',
      'table_registry',
      'user_roles',
      'users',
    ]);
    expect(
      await context.knex('roles').orderBy('name').select('name', 'is_admin'),
    ).toEqual([
      { name: 'admin', is_admin: 1 },
      { name: 'member', is_admin: 0 },
    ]);
    expect(await grantsOf('member')).toEqual([
      { table: 'users', action: 'read' },
    ]);
  });

  it('gives a custom role the table permissions that match its old permission names', async () => {
    await migrateUpTo(AUTH_MIGRATION);
    const roleId = uuidToBinary(randomUUIDv7());
    await context.knex('roles').insert({ id: roleId, name: 'editor' });
    const permissionIds = await context
      .knex('permissions')
      .whereIn('name', ['roles:manage', 'schema:read', 'records:read'])
      .pluck('id');
    await context.knex('role_permissions').insert(
      permissionIds.map((permissionId: unknown) => ({
        roleId,
        permissionId,
      })),
    );

    await context.knex.migrate.latest(config);

    const actions = ['create', 'delete', 'read', 'update'];
    expect(await grantsOf('editor')).toEqual([
      { table: 'column_registry', action: 'read' },
      ...['roles', 'table_permissions'].flatMap((table) =>
        actions.map((action) => ({ table, action })),
      ),
      { table: 'table_registry', action: 'read' },
      ...actions.map((action) => ({ table: 'user_roles', action })),
    ]);
  });

  it('keeps role assignments and gives each one an id', async () => {
    await migrateUpTo(AUTH_MIGRATION);
    const userId = uuidToBinary(randomUUIDv7());
    await context.knex('users').insert({ id: userId, email: 'a@b.c' });
    const memberId: unknown = await context
      .knex('roles')
      .where({ name: 'member' })
      .first('id')
      .then((row: { id: unknown } | undefined) => row?.id);
    await context.knex('user_roles').insert({ userId, roleId: memberId });

    await context.knex.migrate.latest(config);

    expect(
      await context.knex('user_roles').select('id', 'user_id', 'role_id'),
    ).toEqual([{ id: '1', user_id: userId, role_id: memberId }]);
  });

  it('reverts every migration and applies them again', async () => {
    await context.knex.migrate.latest(config);

    await context.knex.migrate.rollback(config, true);
    expect(await tableNames(context.knex)).toEqual(KNEX_TABLES);

    await context.knex.migrate.latest(config);
    expect(await context.knex('table_permissions').pluck('table_name')).toEqual(
      ['users'],
    );
  });
});
