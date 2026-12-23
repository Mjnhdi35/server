import { Test } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import { SchemaStore } from '../registry/schema-store.js';
import {
  NO_LIMITS,
  type PlannedColumn,
  type StoredRelation,
  type StoredTable,
} from '../registry/table-definition.js';
import type { AuthUser } from '../users/users.repository.js';
import { TableAccess } from './table-access.js';
import { TablePolicy } from './table.policy.js';

const keyColumn = (type: 'bigint' | 'uuid'): PlannedColumn => ({
  name: 'id',
  type,
  isRequired: true,
  uniqueKey: null,
  isPrimaryKey: true,
  isAutoIncrement: type === 'bigint',
  isHidden: false,
  isReadonly: false,
  position: 0,
  limits: NO_LIMITS,
  format: null,
  label: null,
});

const user: AuthUser = { id: 'u1', email: 'a@b.c', createdAt: new Date(0) };

const roleRelation: StoredRelation = {
  id: '1',
  manyTable: 'user_roles',
  manyColumn: 'role_id',
  oneTable: 'roles',
  oneAlias: 'user_roles',
  aliasId: '3',
  onDelete: 'cascade',
};
const userRelation: StoredRelation = {
  id: '2',
  manyTable: 'user_roles',
  manyColumn: 'user_id',
  oneTable: 'users',
  oneAlias: null,
  aliasId: null,
  onDelete: 'cascade',
};

const table = (
  name: string,
  columns: readonly string[],
  relations: readonly StoredRelation[],
): StoredTable => ({
  id: name,
  name,
  description: null,
  displayName: null,
  softDeleteColumn: null,
  isSystem: true,
  version: 1,
  columns: [
    { ...keyColumn('bigint'), id: `${name}.id` },
    ...columns.map((column, index) => ({
      ...keyColumn('uuid'),
      id: `${name}.${column}`,
      name: column,
      isPrimaryKey: false,
      position: index + 1,
    })),
  ],
  relations,
});

const schemaTables = new Map([
  [
    'user_roles',
    table('user_roles', ['role_id', 'user_id'], [roleRelation, userRelation]),
  ],
  ['roles', table('roles', ['name'], [roleRelation])],
  ['users', table('users', ['email'], [userRelation])],
]);

async function policyGranting(
  grants: readonly string[],
  isAdmin = false,
): Promise<TablePolicy> {
  const access = {
    isAdmin: vi.fn().mockResolvedValue(isAdmin),
    can: vi.fn((_: string, table: string, action: string) =>
      Promise.resolve(grants.includes(`${table}:${action}`)),
    ),
  };
  const schema = {
    get: vi.fn().mockResolvedValue(schemaTables),
  };
  const moduleRef = await Test.createTestingModule({
    providers: [
      TablePolicy,
      { provide: TableAccess, useValue: access },
      { provide: SchemaStore, useValue: schema },
    ],
  }).compile();
  return moduleRef.get(TablePolicy);
}

describe('TablePolicy', () => {
  it('refuses a request without a signed-in user', async () => {
    const policy = await policyGranting(['user_roles:read']);

    expect(await policy.can(null, 'user_roles', 'read', undefined)).toBe(false);
  });

  it('allows the action the role grants on the table and no other', async () => {
    const policy = await policyGranting(['user_roles:read']);

    expect(await policy.can(user, 'user_roles', 'read', 'id')).toBe(true);
    expect(await policy.can(user, 'user_roles', 'delete', undefined)).toBe(
      false,
    );
  });

  it('lets only an administrator write the registry, whatever the grants', async () => {
    const granted = await policyGranting(['table_registry:create']);
    const admin = await policyGranting([], true);

    expect(await granted.can(user, 'table_registry', 'create', undefined)).toBe(
      false,
    );
    expect(await admin.can(user, 'column_registry', 'delete', undefined)).toBe(
      true,
    );
  });

  it('needs read on a referenced table to read through a reference', async () => {
    const readOnly = await policyGranting(['user_roles:read']);
    const withRoles = await policyGranting(['user_roles:read', 'roles:read']);

    expect(
      await readOnly.can(user, 'user_roles', 'read', 'id,role_id.name'),
    ).toBe(false);
    expect(
      await withRoles.can(user, 'user_roles', 'read', 'id,role_id.name'),
    ).toBe(true);
  });

  it('needs read on every table that a path passes through', async () => {
    const withoutUsers = await policyGranting([
      'roles:read',
      'user_roles:read',
    ]);
    const withUsers = await policyGranting([
      'roles:read',
      'user_roles:read',
      'users:read',
    ]);

    expect(
      await withoutUsers.can(
        user,
        'roles',
        'read',
        'name,user_roles.user_id.email',
      ),
    ).toBe(false);
    expect(
      await withUsers.can(
        user,
        'roles',
        'read',
        'name,user_roles.user_id.email',
      ),
    ).toBe(true);
  });

  it('needs read on the related table to read the ids of an alias', async () => {
    const policy = await policyGranting(['roles:read']);

    expect(await policy.can(user, 'roles', 'read', 'name,user_roles')).toBe(
      false,
    );
  });
});
