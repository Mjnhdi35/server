import type { Knex } from 'knex';
import { uuidToBinary } from '../schema-columns.js';

const permissions = [
  { id: '01a26905-5876-7e60-8d9f-e526c1f083a5', name: 'users:read' },
  { id: '01a26905-5876-744c-a566-b84403ca15f8', name: 'users:write' },
  { id: '01a26905-5876-7cfe-a535-6eb2e319d061', name: 'roles:manage' },
  { id: '01a27000-0000-7000-8000-000000000001', name: 'schema:read' },
  { id: '01a27000-0000-7000-8000-000000000002', name: 'schema:write' },
  { id: '01a27000-0000-7000-8000-000000000003', name: 'records:read' },
  { id: '01a27000-0000-7000-8000-000000000004', name: 'records:write' },
];

const roles = [
  { id: '01a26905-5876-703b-8aed-2d64fe7ff7a7', name: 'admin' },
  { id: '01a26905-5876-71cd-82c9-d7ed82cf9357', name: 'member' },
];

const grants: Record<string, readonly string[]> = {
  admin: permissions.map((permission) => permission.name),
  member: ['users:read'],
};

const idOf = (
  rows: readonly { id: string; name: string }[],
  name: string,
): Buffer => {
  const row = rows.find((candidate) => candidate.name === name);
  if (row === undefined) {
    throw new Error(`Unknown seed name: ${name}`);
  }
  return uuidToBinary(row.id);
};

export async function up(knex: Knex): Promise<void> {
  await knex('permissions').insert(
    permissions.map(({ id, name }) => ({ id: uuidToBinary(id), name })),
  );
  await knex('roles').insert(
    roles.map(({ id, name }) => ({ id: uuidToBinary(id), name })),
  );
  await knex('role_permissions').insert(
    Object.entries(grants).flatMap(([role, names]) =>
      names.map((permission) => ({
        roleId: idOf(roles, role),
        permissionId: idOf(permissions, permission),
      })),
    ),
  );
}

export async function down(knex: Knex): Promise<void> {
  await knex('roles')
    .whereIn(
      'name',
      roles.map((role) => role.name),
    )
    .delete();
  await knex('permissions')
    .whereIn(
      'name',
      permissions.map((permission) => permission.name),
    )
    .delete();
}
