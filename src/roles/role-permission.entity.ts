import { Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { binaryUuidColumn } from '../database/binary-uuid-column.js';
import { Permission } from './permission.entity.js';
import { Role } from './role.entity.js';

@Entity('role_permissions')
export class RolePermission {
  @PrimaryColumn({ ...binaryUuidColumn, name: 'roleId' })
  roleId: string;

  @PrimaryColumn({ ...binaryUuidColumn, name: 'permissionId' })
  permissionId: string;

  @ManyToOne(() => Role, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'roleId' })
  role: Role;

  @ManyToOne(() => Permission, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'permissionId' })
  permission: Permission;
}
