import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { uuidBinaryTransformer } from '../database/uuid-binary.transformer.js';
import { Permission } from './permission.entity.js';
import { RolePermission } from './role-permission.entity.js';
import { UserRole } from './user-role.entity.js';

@Injectable()
export class PermissionsRepository {
  constructor(
    @InjectRepository(UserRole)
    private readonly userRoles: Repository<UserRole>,
  ) {}

  async findPermissionNamesByUser(userId: string): Promise<string[]> {
    const rows = await this.userRoles
      .createQueryBuilder('userRole')
      .innerJoin(
        RolePermission,
        'rolePermission',
        'rolePermission.roleId = userRole.roleId',
      )
      .innerJoin(
        Permission,
        'permission',
        'permission.id = rolePermission.permissionId',
      )
      .select('permission.name', 'name')
      .distinct(true)
      .where('userRole.userId = :userId', {
        userId: uuidBinaryTransformer.to(userId),
      })
      .getRawMany<{ name: string }>();
    return rows.map((row) => row.name);
  }

  async findUserIdsByRole(roleId: string): Promise<string[]> {
    const rows = await this.userRoles
      .createQueryBuilder('userRole')
      .select('userRole.userId', 'userId')
      .where('userRole.roleId = :roleId', {
        roleId: uuidBinaryTransformer.to(roleId),
      })
      .getRawMany<{ userId: Buffer }>();
    return rows.map((row) => uuidBinaryTransformer.from(row.userId));
  }
}
