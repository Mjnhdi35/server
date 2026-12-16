import { Test } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import { SchemaStore } from '../registry/schema-store.js';
import type { StoredTable } from '../registry/table-definition.js';
import { idColumn } from '../schema/planned-column.js';
import type { AuthUser } from '../users/users.repository.js';
import { TableAccess } from './table-access.js';
import { TablePolicy } from './table.policy.js';

const user: AuthUser = { id: 'u1', email: 'a@b.c', createdAt: new Date(0) };

const userRoles: StoredTable = {
  id: '1',
  name: 'user_roles',
  description: null,
  isSystem: true,
  version: 1,
  columns: [
    { ...idColumn('bigint'), id: '1' },
    {
      ...idColumn('uuid'),
      id: '2',
      name: 'role_id',
      isPrimaryKey: false,
      position: 1,
      references: { table: 'roles', column: 'id', onDelete: 'cascade' },
    },
  ],
};

async function policyGranting(grants: readonly string[]): Promise<TablePolicy> {
  const access = {
    can: vi.fn((_: string, table: string, action: string) =>
      Promise.resolve(grants.includes(`${table}:${action}`)),
    ),
  };
  const schema = {
    get: vi.fn().mockResolvedValue(new Map([['user_roles', userRoles]])),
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
});
