import { Injectable } from '@nestjs/common';
import { PermissionCache } from './permission-cache.js';
import { PermissionsRepository } from './permissions.repository.js';
import { type PermissionName, toPermissionName } from './roles.constants.js';

@Injectable()
export class PermissionsService {
  constructor(
    private readonly repository: PermissionsRepository,
    private readonly cache: PermissionCache,
  ) {}

  async resolve(userId: string): Promise<PermissionName[]> {
    const cached = await this.cache.get(userId);
    if (cached !== undefined) {
      return cached;
    }
    const names = await this.repository.findPermissionNamesByUser(userId);
    const granted = names.flatMap((name) => {
      const known = toPermissionName(name);
      return known === undefined ? [] : [known];
    });
    await this.cache.set(userId, granted);
    return granted;
  }

  async has(userId: string, permission: PermissionName): Promise<boolean> {
    return (await this.resolve(userId)).includes(permission);
  }

  async forgetUsers(userIds: readonly string[]): Promise<void> {
    await this.cache.delete(userIds);
  }

  async forgetRoleHolders(roleId: string): Promise<void> {
    await this.forgetUsers(await this.repository.findUserIdsByRole(roleId));
  }
}
