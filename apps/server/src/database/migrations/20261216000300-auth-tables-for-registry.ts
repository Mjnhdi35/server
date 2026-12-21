import type { Knex } from 'knex';
import { z } from '@monorepo/validation';
import {
  createdAtColumn,
  renameColumn,
  updatedAtColumn,
  uuidColumn,
  uuidToBinary,
} from '../schema-columns.js';

const bytes = z.instanceof(Buffer);

// ADR-0008: the auth tables get snake_case columns and an `id` on every table, so the registry
// can describe them, and table permissions replace the permission names.

const RENAMES: Record<string, readonly (readonly [string, string])[]> = {
  users: [
    ['passwordHash', 'password_hash'],
    ['createdAt', 'created_at'],
    ['updatedAt', 'updated_at'],
    ['deletedAt', 'deleted_at'],
  ],
  roles: [
    ['createdAt', 'created_at'],
    ['updatedAt', 'updated_at'],
  ],
  user_roles: [
    ['userId', 'user_id'],
    ['roleId', 'role_id'],
  ],
};

const ALL_ACTIONS = ['read', 'create', 'update', 'delete'] as const;
const WRITE_ACTIONS = ['create', 'update', 'delete'] as const;

/** The table permissions that replace each old permission name. */
const GRANTS_BY_NAME: Record<
  string,
  readonly { table: string; actions: readonly string[] }[]
> = {
  'users:read': [{ table: 'users', actions: ['read'] }],
  'users:write': [{ table: 'users', actions: WRITE_ACTIONS }],
  'roles:manage': ['roles', 'user_roles', 'table_permissions'].map((table) => ({
    table,
    actions: ALL_ACTIONS,
  })),
  'schema:read': ['table_registry', 'column_registry'].map((table) => ({
    table,
    actions: ['read'],
  })),
  'schema:write': ['table_registry', 'column_registry'].map((table) => ({
    table,
    actions: WRITE_ACTIONS,
  })),
};

// The rows of 20261215000300-seed-default-roles, restored by `down`.
const PERMISSIONS = [
  { id: '01a26905-5876-7e60-8d9f-e526c1f083a5', name: 'users:read' },
  { id: '01a26905-5876-744c-a566-b84403ca15f8', name: 'users:write' },
  { id: '01a26905-5876-7cfe-a535-6eb2e319d061', name: 'roles:manage' },
  { id: '01a27000-0000-7000-8000-000000000001', name: 'schema:read' },
  { id: '01a27000-0000-7000-8000-000000000002', name: 'schema:write' },
  { id: '01a27000-0000-7000-8000-000000000003', name: 'records:read' },
  { id: '01a27000-0000-7000-8000-000000000004', name: 'records:write' },
];

export async function up(knex: Knex): Promise<void> {
  await renameColumns(knex, 'up');

  await knex.schema.alterTable('user_roles', (table) => {
    table.unique(['user_id', 'role_id'], {
      indexName: 'UQ_user_roles_user_id_role_id',
    });
  });
  await knex.schema.alterTable('user_roles', (table) => {
    table.dropPrimary();
  });
  await knex.schema.alterTable('user_roles', (table) => {
    table.bigIncrements('id', { primaryKey: true }).first();
  });

  await knex.schema.alterTable('roles', (table) => {
    table.boolean('is_admin').notNullable().defaultTo(false);
  });
  await knex('roles').where({ name: 'admin' }).update({ is_admin: true });

  await knex.schema.createTable('table_permissions', (table) => {
    table.bigIncrements('id', { primaryKey: true });
    uuidColumn(table, 'role_id');
    table.string('table_name', 64).notNullable();
    table.string('action', 16).notNullable();
    table
      .foreign('role_id', 'FK_table_permissions_role_id')
      .references('id')
      .inTable('roles')
      .onDelete('CASCADE');
    table.unique(['role_id', 'table_name', 'action'], {
      indexName: 'UQ_table_permissions_role_table_action',
    });
  });

  const held = z.array(z.object({ roleId: bytes, name: z.string() })).parse(
    await knex('role_permissions as rp')
      .join('permissions as p', 'p.id', 'rp.permissionId')
      .join('roles as r', 'r.id', 'rp.roleId')
      // An admin role passes every check, so it needs no rows.
      .where('r.is_admin', false)
      .select('rp.roleId as roleId', 'p.name as name'),
  );
  const rows = held.flatMap(({ roleId, name }) =>
    (GRANTS_BY_NAME[name] ?? []).flatMap(({ table, actions }) =>
      actions.map((action) => ({ role_id: roleId, table_name: table, action })),
    ),
  );
  if (rows.length > 0) {
    await knex('table_permissions').insert(rows).onConflict().ignore();
  }

  await knex.schema.dropTable('role_permissions');
  await knex.schema.dropTable('permissions');
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.createTable('permissions', (table) => {
    uuidColumn(table, 'id').primary();
    table.string('name', 100).notNullable().unique({
      indexName: 'UQ_permissions_name',
    });
    createdAtColumn(knex, table);
    updatedAtColumn(knex, table);
  });
  await knex.schema.createTable('role_permissions', (table) => {
    uuidColumn(table, 'roleId');
    uuidColumn(table, 'permissionId');
    table.primary(['roleId', 'permissionId']);
    table
      .foreign('roleId', 'FK_b4599f8b8f548d35850afa2d12c')
      .references('id')
      .inTable('roles')
      .onDelete('CASCADE')
      .onUpdate('NO ACTION');
    table
      .foreign('permissionId', 'FK_06792d0c62ce6b0203c03643cdd')
      .references('id')
      .inTable('permissions')
      .onDelete('CASCADE')
      .onUpdate('NO ACTION');
  });
  await knex('permissions').insert(
    PERMISSIONS.map(({ id, name }) => ({ id: uuidToBinary(id), name })),
  );
  await grantByName(
    knex,
    'admin',
    PERMISSIONS.map(({ name }) => name),
  );
  await grantByName(knex, 'member', ['users:read']);

  await knex.schema.dropTable('table_permissions');
  await knex.schema.alterTable('roles', (table) => {
    table.dropColumn('is_admin');
  });

  await knex.schema.alterTable('user_roles', (table) => {
    table.dropColumn('id');
  });
  await knex.schema.alterTable('user_roles', (table) => {
    table.primary(['user_id', 'role_id']);
  });
  await knex.schema.alterTable('user_roles', (table) => {
    table.dropUnique(['user_id', 'role_id'], 'UQ_user_roles_user_id_role_id');
  });

  await renameColumns(knex, 'down');
}

async function renameColumns(knex: Knex, direction: 'up' | 'down') {
  for (const [tableName, pairs] of Object.entries(RENAMES)) {
    for (const [camel, snake] of pairs) {
      if (direction === 'up') {
        await renameColumn(knex, tableName, camel, snake);
      } else {
        await renameColumn(knex, tableName, snake, camel);
      }
    }
  }
}

async function grantByName(
  knex: Knex,
  roleName: string,
  permissionNames: readonly string[],
): Promise<void> {
  const role = z
    .object({ id: bytes })
    .optional()
    .parse(await knex('roles').where({ name: roleName }).first('id'));
  if (role === undefined) {
    return;
  }
  const ids = z
    .array(bytes)
    .parse(
      await knex('permissions').whereIn('name', permissionNames).pluck('id'),
    );
  await knex('role_permissions').insert(
    ids.map((permissionId) => ({ roleId: role.id, permissionId })),
  );
}
