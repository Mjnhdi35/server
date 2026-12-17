import { Test } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import { AccessCache } from './access-cache.js';
import { AccessRepository, type AdminHolding } from './access.repository.js';
import type { Access } from './table-action.js';
import { TableAccess } from './table-access.js';

const holding = (userId: string, roleId = 'admin-role'): AdminHolding => ({
  userRoleId: `${userId}-${roleId}`,
  userId,
  roleId,
});

async function accessWith(options: {
  access?: Access;
  cached?: Access;
  holdings?: AdminHolding[];
}) {
  const repository = {
    findAccess: vi
      .fn()
      .mockResolvedValue(options.access ?? { isAdmin: false, grants: [] }),
    findUserIdsByRole: vi.fn().mockResolvedValue([]),
    findAdminHoldings: vi.fn().mockResolvedValue(options.holdings ?? []),
  };
  const cache = {
    get: vi.fn().mockResolvedValue(options.cached),
    set: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
  };
  const moduleRef = await Test.createTestingModule({
    providers: [
      TableAccess,
      { provide: AccessRepository, useValue: repository },
      { provide: AccessCache, useValue: cache },
    ],
  }).compile();
  return { repository, cache, tableAccess: moduleRef.get(TableAccess) };
}

describe('TableAccess.can', () => {
  it('allows the actions a role grants on a table and nothing else', async () => {
    const { tableAccess } = await accessWith({
      access: { isAdmin: false, grants: ['books:read'] },
    });

    expect(await tableAccess.can('u1', 'books', 'read')).toBe(true);
    expect(await tableAccess.can('u1', 'books', 'delete')).toBe(false);
    expect(await tableAccess.can('u1', 'users', 'read')).toBe(false);
  });

  it('allows an admin every action on every table, including later tables', async () => {
    const { tableAccess } = await accessWith({
      access: { isAdmin: true, grants: [] },
    });

    expect(await tableAccess.can('u1', 'changeset_log', 'read')).toBe(true);
    expect(await tableAccess.can('u1', 'anything', 'delete')).toBe(true);
  });

  it('answers from the cache without asking the database', async () => {
    const { tableAccess, repository } = await accessWith({
      cached: { isAdmin: false, grants: ['books:read'] },
    });

    expect(await tableAccess.can('u1', 'books', 'read')).toBe(true);
    expect(repository.findAccess).not.toHaveBeenCalled();
  });

  it('caches what it read from the database', async () => {
    const access = { isAdmin: false, grants: ['books:read'] };
    const { tableAccess, cache } = await accessWith({ access });

    await tableAccess.can('u1', 'books', 'read');

    expect(cache.set).toHaveBeenCalledWith('u1', access);
  });
});

describe('TableAccess.assertAdminRemains', () => {
  it('refuses a change that removes the last admin assignment', async () => {
    const { tableAccess } = await accessWith({ holdings: [holding('u1')] });

    await expect(
      tableAccess.assertAdminRemains((h) => h.userId === 'u1'),
    ).rejects.toMatchObject({ code: 'LAST_ADMIN', status: 409 });
  });

  it('allows the change while another user keeps an admin role', async () => {
    const { tableAccess } = await accessWith({
      holdings: [holding('u1'), holding('u2')],
    });

    await expect(
      tableAccess.assertAdminRemains((h) => h.userId === 'u1'),
    ).resolves.toBeUndefined();
  });

  it('allows any change when no user is an admin yet', async () => {
    const { tableAccess } = await accessWith({ holdings: [] });

    await expect(
      tableAccess.assertAdminRemains(() => true),
    ).resolves.toBeUndefined();
  });
});
