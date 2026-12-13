import {
  Body,
  Controller,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  HttpCode,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { HasPermission } from './has-permission.policy.js';
import {
  type CreateRoleInput,
  type SetRolePermissionsInput,
  createRoleSchema,
  setRolePermissionsSchema,
} from './roles.schema.js';
import { RolesService } from './roles.service.js';

@Controller('roles')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Can(HasPermission, 'has', () => ['roles:manage'])
  @Post()
  async create(
    @Body({ schema: createRoleSchema }) body: CreateRoleInput,
  ): Promise<{ id: string; name: string }> {
    const role = await this.roles.createRole(body.name);
    return { id: role.id, name: role.name };
  }

  @Can(HasPermission, 'has', () => ['roles:manage'])
  @Put(':roleId/permissions')
  @HttpCode(200)
  setPermissions(
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @Body({ schema: setRolePermissionsSchema })
    body: SetRolePermissionsInput,
  ): Promise<void> {
    return this.roles.setPermissions(roleId, body.permissions);
  }
}
