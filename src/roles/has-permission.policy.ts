import { Policy } from '@nestjs/authorization';
import type { User } from '../users/user.entity.js';
import { PermissionsService } from './permissions.service.js';
import type { PermissionName } from './roles.constants.js';

@Policy()
export class HasPermission {
  constructor(private readonly permissions: PermissionsService) {}

  async has(user: User | null, permission: PermissionName): Promise<boolean> {
    if (user === null) {
      return false;
    }
    return this.permissions.has(user.id, permission);
  }
}
