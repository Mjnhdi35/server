import { Injectable } from '@nestjs/common';
import { BusinessError } from '../common/errors/business-error.js';
import { AccessCache } from './access-cache.js';
import { type AdminHolding, AccessRepository } from './access.repository.js';
import { type Access, allows, type TableAction } from './table-action.js';

@Injectable()
export class TableAccess {
  constructor(
    private readonly repository: AccessRepository,
    private readonly cache: AccessCache,
  ) {}

  async can(
    userId: string,
    table: string,
    action: TableAction,
  ): Promise<boolean> {
    return allows(await this.accessOf(userId), table, action);
  }

  async isAdmin(userId: string): Promise<boolean> {
    return (await this.accessOf(userId)).isAdmin;
  }

  async forgetUsers(userIds: readonly string[]): Promise<void> {
    await this.cache.delete(userIds);
  }

  async forgetRoleHolders(roleId: string): Promise<void> {
    await this.forgetUsers(await this.repository.findUserIdsByRole(roleId));
  }

  /**
   * Refuses a change that would leave no user holding an admin role, so one request cannot lock
   * every admin out (ADR-0008, point 12). `removes` picks the assignments the change takes away.
   */
  async assertAdminRemains(
    removes: (holding: AdminHolding) => boolean,
  ): Promise<void> {
    const holdings = await this.repository.findAdminHoldings();
    if (holdings.length > 0 && holdings.every(removes)) {
      throw new BusinessError(
        'LAST_ADMIN',
        'This change would leave no user with an admin role',
      );
    }
  }

  private async accessOf(userId: string): Promise<Access> {
    let access = await this.cache.get(userId);
    if (access === undefined) {
      access = await this.repository.findAccess(userId);
      await this.cache.set(userId, access);
    }
    return access;
  }
}
