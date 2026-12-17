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
const RELATION_MIGRATION = '20261216000400-create-relation-registry';
const NORMALIZE_MIGRATION = '20261217000100-normalize-registry';
const LIMITS_MIGRATION = '20261217000200-column-limits-and-soft-delete';

// Each test runs every migration from an empty database.
describe('migrations (integration)', { timeout: 30_000 }, () => {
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
      .join('table_registry as t', 't.id', 'p.table_id')
      .where('r.name', role)
      .orderBy(['t.name', 'p.action'])
      .select('t.name as table', 'p.action as action');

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
    expect(await grantsOf('member')).toEqual([
      { table: 'users', action: 'read' },
    ]);
  }, 30_000);

  it('moves each reference of column_registry to relation_registry, and back on revert', async () => {
    await migrateUpTo(RELATION_MIGRATION);
    const { knex } = context;
    const column = (tableId: unknown, name: string, position: number) => ({
      table_id: tableId,
      name,
      column_type: name.endsWith('_id') ? 'bigint' : 'string',
      is_required: false,
      is_unique: false,
      is_primary_key: false,
      is_auto_increment: false,
      position,
    });
    const [columnRegistry] = await knex('table_registry').insert({
      name: 'column_registry',
      is_system: true,
      version: 1,
    });
    const [books] = await knex('table_registry').insert({
      name: 'books',
      is_system: false,
      version: 1,
    });
    await knex('column_registry').insert([
      column(columnRegistry, 'name', 0),
      column(columnRegistry, 'reference_table', 1),
      column(columnRegistry, 'reference_column', 2),
      column(columnRegistry, 'position', 3),
      {
        ...column(books, 'author_id', 0),
        reference_table: 'authors',
        reference_column: 'id',
      },
    ]);
    const describedColumns = () =>
      knex('column_registry')
        .where({ table_id: columnRegistry })
        .orderBy('position')
        .select('name', 'position');

    await knex.migrate.up(config);

    expect(
      await knex('relation_registry').select(
        'many_table',
        'many_column',
        'one_table',
        'one_alias',
      ),
    ).toEqual([
      {
        many_table: 'books',
        many_column: 'author_id',
        one_table: 'authors',
        one_alias: null,
      },
    ]);
    expect(await describedColumns()).toEqual([
      { name: 'name', position: 0 },
      { name: 'position', position: 1 },
    ]);

    await knex.migrate.down(config);

    expect(
      await knex('column_registry')
        .where({ table_id: books })
        .select('reference_table', 'reference_column'),
    ).toEqual([{ reference_table: 'authors', reference_column: 'id' }]);
    expect(await describedColumns()).toEqual([
      { name: 'name', position: 0 },
      { name: 'reference_table', position: 1 },
      { name: 'reference_column', position: 2 },
      { name: 'position', position: 3 },
    ]);
  });

  describe('normalizing the registry (ADR-0010)', () => {
    const column = (
      tableId: unknown,
      name: string,
      position: number,
      flags: { isUnique?: boolean; isPrimaryKey?: boolean } = {},
    ) => ({
      table_id: tableId,
      name,
      column_type: 'bigint',
      is_required: true,
      is_unique: flags.isUnique ?? false,
      is_primary_key: flags.isPrimaryKey ?? false,
      is_auto_increment: flags.isPrimaryKey ?? false,
      position,
    });

    const registerBooksAndAuthors = async () => {
      const { knex } = context;
      await knex.schema.createTable('authors', (table) => {
        table.bigIncrements('id', { primaryKey: true });
      });
      await knex.schema.createTable('books', (table) => {
        table.bigIncrements('id', { primaryKey: true });
        table.bigInteger('author_id').unsigned().notNullable().unique();
        table
          .foreign('author_id')
          .references('id')
          .inTable('authors')
          .onDelete('CASCADE');
      });
      const [authors] = await knex('table_registry').insert({
        name: 'authors',
        is_system: false,
        version: 1,
      });
      const [books] = await knex('table_registry').insert({
        name: 'books',
        is_system: false,
        version: 1,
      });
      await knex('column_registry').insert([
        column(authors, 'id', 0, { isPrimaryKey: true }),
        column(books, 'id', 0, { isPrimaryKey: true }),
        column(books, 'author_id', 1, { isUnique: true }),
      ]);
      await knex('relation_registry').insert({
        many_table: 'books',
        many_column: 'author_id',
        one_table: 'authors',
        one_alias: 'book',
      });
      return { authors: String(authors), books: String(books) };
    };

    it('moves keys, unique flags, relations, aliases and permissions onto ids, and back on revert', async () => {
      await migrateUpTo(NORMALIZE_MIGRATION);
      const { knex } = context;
      const { authors, books } = await registerBooksAndAuthors();
      const editorId = uuidToBinary(randomUUIDv7());
      await knex('roles').insert({ id: editorId, name: 'editor' });
      await knex('table_permissions').insert({
        role_id: editorId,
        table_name: 'books',
        action: 'read',
      });

      await knex.migrate.up(config);

      const fields = await knex('column_registry')
        .whereIn('table_id', [authors, books])
        .orderBy('id')
        .select(
          'name',
          'kind',
          'unique_key',
          'references_table_id',
          'on_delete',
          'inverse_of_column_id',
        );
      const authorId = await knex('column_registry')
        .where({ table_id: books, name: 'author_id' })
        .first('id');
      expect(fields).toEqual([
        {
          name: 'id',
          kind: 'column',
          unique_key: null,
          references_table_id: null,
          on_delete: null,
          inverse_of_column_id: null,
        },
        {
          name: 'id',
          kind: 'column',
          unique_key: null,
          references_table_id: null,
          on_delete: null,
          inverse_of_column_id: null,
        },
        {
          name: 'author_id',
          kind: 'column',
          unique_key: 'author_id',
          references_table_id: authors,
          on_delete: 'cascade',
          inverse_of_column_id: null,
        },
        {
          name: 'book',
          kind: 'alias',
          unique_key: null,
          references_table_id: null,
          on_delete: null,
          inverse_of_column_id: authorId?.id,
        },
      ]);
      expect(
        await knex('table_registry as t')
          .join('column_registry as c', 'c.id', 't.primary_column_id')
          .whereIn('t.id', [authors, books])
          .orderBy('t.name')
          .select('t.name as table', 'c.name as key'),
      ).toEqual([
        { table: 'authors', key: 'id' },
        { table: 'books', key: 'id' },
      ]);
      expect(await grantsOf('editor')).toEqual([
        { table: 'books', action: 'read' },
      ]);

      await knex.migrate.down(config);

      expect(
        await knex('relation_registry').select(
          'many_table',
          'many_column',
          'one_table',
          'one_alias',
        ),
      ).toEqual([
        {
          many_table: 'books',
          many_column: 'author_id',
          one_table: 'authors',
          one_alias: 'book',
        },
      ]);
      expect(
        await knex('column_registry')
          .where({ table_id: books })
          .orderBy('position')
          .select('name', 'is_unique', 'is_primary_key'),
      ).toEqual([
        { name: 'id', is_unique: 0, is_primary_key: 1 },
        { name: 'author_id', is_unique: 1, is_primary_key: 0 },
      ]);
      expect(
        await knex('table_permissions')
          .where({ role_id: editorId })
          .select('table_name', 'action'),
      ).toEqual([{ table_name: 'books', action: 'read' }]);
    }, 30_000);

    it('stops before any change when a permission names a table that is not registered', async () => {
      await migrateUpTo(NORMALIZE_MIGRATION);
      const { knex } = context;
      const editorId = uuidToBinary(randomUUIDv7());
      await knex('roles').insert({ id: editorId, name: 'editor' });
      await knex('table_permissions').insert({
        role_id: editorId,
        table_name: 'shelves',
        action: 'read',
      });

      await expect(knex.migrate.up(config)).rejects.toThrow(
        'table_permissions on shelves: the table is not registered',
      );
      expect(await tableNames(knex)).toContain('relation_registry');
    }, 30_000);

    it('refuses to revert when a user table has a unique set of two columns', async () => {
      await migrateUpTo(NORMALIZE_MIGRATION);
      const { knex } = context;
      const { books } = await registerBooksAndAuthors();
      await knex.migrate.up(config);
      await knex('column_registry')
        .where({ table_id: books })
        .update({ unique_key: 'id_author_id' });

      await expect(knex.migrate.down(config)).rejects.toThrow(
        'is_unique cannot describe a unique set of several columns: books.id_author_id',
      );
    }, 30_000);
  });

  it('stores the length of registered string columns and the email format, and reverts', async () => {
    await migrateUpTo(LIMITS_MIGRATION);
    const { knex } = context;
    const users = await knex('table_registry')
      .where({ name: 'users' })
      .first('id');
    await knex('column_registry').insert({
      table_id: users.id,
      name: 'email',
      kind: 'column',
      column_type: 'string',
      is_required: true,
      is_auto_increment: false,
      is_hidden: false,
      is_readonly: false,
      position: 1,
    });

    await knex.migrate.up(config);

    expect(
      await knex('column_registry')
        .where({ name: 'email' })
        .first('max_length', 'format'),
    ).toEqual({ max_length: 255, format: 'email' });

    await knex('column_registry').insert({
      table_id: users.id,
      name: 'deleted_at',
      kind: 'column',
      column_type: 'decimal',
      is_required: false,
      is_auto_increment: false,
      is_hidden: false,
      is_readonly: false,
      position: 2,
    });
    await expect(knex.migrate.down(config)).rejects.toThrow(/decimal or enum/);

    await knex('column_registry').where({ column_type: 'decimal' }).delete();
    await knex.migrate.down(config);
    expect(await knex.schema.hasColumn('column_registry', 'max_length')).toBe(
      false,
    );
  }, 30_000);
});
