import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isMysqlDuplicateEntry } from '../database/mysql-errors.js';
import { UsersService } from '../users/users.service.js';
import { PermissionsService } from './permissions.service.js';
import { Role } from './role.entity.js';
import type { PermissionName } from './roles.constants.js';
import { RolesRepository } from './roles.repository.js';

@Injectable()
export class RolesService {
  constructor(
    private readonly roles: RolesRepository,
    private readonly users: UsersService,
    private readonly permissions: PermissionsService,
  ) {}

  async createRole(name: string): Promise<Role> {
    try {
      return await this.roles.createRole(name);
    } catch (error) {
      if (isMysqlDuplicateEntry(error)) {
        throw new ConflictException('Role name already exists');
      }
      throw error;
    }
  }

  async setPermissions(
    roleId: string,
    names: readonly PermissionName[],
  ): Promise<void> {
    await this.requireRole(roleId);
    await this.roles.replaceRolePermissions(roleId, names);
    await this.permissions.forgetRoleHolders(roleId);
  }

  async assignRole(userId: string, roleId: string): Promise<void> {
    await this.requireUser(userId);
    await this.requireRole(roleId);
    await this.roles.assignRole(userId, roleId);
    await this.permissions.forgetUsers([userId]);
  }

  async revokeRole(userId: string, roleId: string): Promise<void> {
    await this.requireUser(userId);
    await this.roles.removeRole(userId, roleId);
    await this.permissions.forgetUsers([userId]);
  }

  private async requireRole(roleId: string): Promise<Role> {
    const role = await this.roles.findRoleById(roleId);
    if (!role) {
      throw new NotFoundException('Role not found');
    }
    return role;
  }

  private async requireUser(userId: string): Promise<void> {
    if (!(await this.users.findById(userId))) {
      throw new NotFoundException('User not found');
    }
  }
}
