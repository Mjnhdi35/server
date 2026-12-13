import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RedisModule } from '../redis/redis.module.js';
import { UsersModule } from '../users/users.module.js';
import { HasPermission } from './has-permission.policy.js';
import { Permission } from './permission.entity.js';
import { PermissionCache } from './permission-cache.js';
import { PermissionsRepository } from './permissions.repository.js';
import { PermissionsService } from './permissions.service.js';
import { RolePermission } from './role-permission.entity.js';
import { Role } from './role.entity.js';
import { RolesController } from './roles.controller.js';
import { RolesRepository } from './roles.repository.js';
import { RolesService } from './roles.service.js';
import { UserRole } from './user-role.entity.js';
import { UserRolesController } from './user-roles.controller.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Role, Permission, RolePermission, UserRole]),
    RedisModule,
    UsersModule,
  ],
  controllers: [RolesController, UserRolesController],
  providers: [
    PermissionsRepository,
    PermissionCache,
    PermissionsService,
    HasPermission,
    RolesRepository,
    RolesService,
  ],
  exports: [PermissionsService],
})
export class RolesModule {}
