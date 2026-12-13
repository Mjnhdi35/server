import { Test } from '@nestjs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PermissionCache } from './permission-cache.js';
import { PermissionsRepository } from './permissions.repository.js';
import { PermissionsService } from './permissions.service.js';

const userId = 'a1b2c3d4-0000-7000-8000-000000000001';
const roleId = 'a1b2c3d4-0000-7000-8000-000000000002';

describe('PermissionsService', () => {
  let service: PermissionsService;
  let repository: {
    findPermissionNamesByUser: ReturnType<typeof vi.fn>;
    findUserIdsByRole: ReturnType<typeof vi.fn>;
  };
  let cache: {
    get: ReturnType<typeof vi.fn>;
    set: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    repository = {
      findPermissionNamesByUser: vi.fn().mockResolvedValue([]),
      findUserIdsByRole: vi.fn().mockResolvedValue([]),
    };
    cache = {
      get: vi.fn().mockResolvedValue(undefined),
      set: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [
        PermissionsService,
        { provide: PermissionsRepository, useValue: repository },
        { provide: PermissionCache, useValue: cache },
      ],
    }).compile();
    service = moduleRef.get(PermissionsService);
  });

  it('returns cached permissions without reading the database', async () => {
    cache.get.mockResolvedValue(['users:read']);

    await expect(service.resolve(userId)).resolves.toEqual(['users:read']);
    expect(repository.findPermissionNamesByUser).not.toHaveBeenCalled();
  });

  it('reads the database on a cache miss and stores the result', async () => {
    repository.findPermissionNamesByUser.mockResolvedValue(['users:read']);

    await expect(service.resolve(userId)).resolves.toEqual(['users:read']);
    expect(cache.set).toHaveBeenCalledWith(userId, ['users:read']);
  });

  it('drops permission names this code does not define', async () => {
    repository.findPermissionNamesByUser.mockResolvedValue([
      'users:read',
      'billing:refund',
    ]);

    await expect(service.resolve(userId)).resolves.toEqual(['users:read']);
  });

  it('answers false for a permission the user does not hold', async () => {
    cache.get.mockResolvedValue(['users:read']);

    await expect(service.has(userId, 'roles:manage')).resolves.toBe(false);
  });

  it('forgets the cached permissions of every user holding the role', async () => {
    repository.findUserIdsByRole.mockResolvedValue([userId]);

    await service.forgetRoleHolders(roleId);

    expect(repository.findUserIdsByRole).toHaveBeenCalledWith(roleId);
    expect(cache.delete).toHaveBeenCalledWith([userId]);
  });
});
