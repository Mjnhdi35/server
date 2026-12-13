import {
  Controller,
  Delete,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Put,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { HasPermission } from './has-permission.policy.js';
import { RolesService } from './roles.service.js';

@Controller('users/:userId/roles')
export class UserRolesController {
  constructor(private readonly roles: RolesService) {}

  @Can(HasPermission, 'has', () => ['roles:manage'])
  @Put(':roleId')
  @HttpCode(200)
  assign(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Param('roleId', ParseUUIDPipe) roleId: string,
  ): Promise<void> {
    return this.roles.assignRole(userId, roleId);
  }

  @Can(HasPermission, 'has', () => ['roles:manage'])
  @Delete(':roleId')
  @HttpCode(204)
  revoke(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Param('roleId', ParseUUIDPipe) roleId: string,
  ): Promise<void> {
    return this.roles.revokeRole(userId, roleId);
  }
}
