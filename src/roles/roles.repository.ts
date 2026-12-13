import { Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { uuidBinaryTransformer } from '../database/uuid-binary.transformer.js';
import { Permission } from './permission.entity.js';
import { RolePermission } from './role-permission.entity.js';
import { Role } from './role.entity.js';
import type { PermissionName } from './roles.constants.js';
import { UserRole } from './user-role.entity.js';

@Injectable()
export class RolesRepository {
  constructor(private readonly dataSource: DataSource) {}

  createRole(name: string): Promise<Role> {
    const manager = this.dataSource.manager;
    return manager.save(manager.create(Role, { name }));
  }

  findRoleById(roleId: string): Promise<Role | null> {
    return this.dataSource.manager.findOneBy(Role, { id: roleId });
  }

  replaceRolePermissions(
    roleId: string,
    names: readonly PermissionName[],
  ): Promise<void> {
    return this.dataSource.transaction(async (manager) => {
      await manager
        .createQueryBuilder()
        .delete()
        .from(RolePermission)
        .where('roleId = :roleId', {
          roleId: uuidBinaryTransformer.to(roleId),
        })
        .execute();
      if (names.length === 0) {
        return;
      }
      const permissions = await manager.findBy(Permission, { name: In(names) });
      await manager.insert(
        RolePermission,
        permissions.map((permission) => ({
          roleId,
          permissionId: permission.id,
        })),
      );
    });
  }

  async assignRole(userId: string, roleId: string): Promise<void> {
    await this.dataSource.manager
      .createQueryBuilder()
      .insert()
      .into(UserRole)
      .values({ userId, roleId })
      .orIgnore()
      .execute();
  }

  async removeRole(userId: string, roleId: string): Promise<void> {
    await this.dataSource.manager
      .createQueryBuilder()
      .delete()
      .from(UserRole)
      .where('userId = :userId AND roleId = :roleId', {
        userId: uuidBinaryTransformer.to(userId),
        roleId: uuidBinaryTransformer.to(roleId),
      })
      .execute();
  }
}
