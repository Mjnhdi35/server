import { Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { binaryUuidColumn } from '../database/binary-uuid-column.js';
import { User } from '../users/user.entity.js';
import { Role } from './role.entity.js';

@Entity('user_roles')
export class UserRole {
  @PrimaryColumn({ ...binaryUuidColumn, name: 'userId' })
  userId: string;

  @PrimaryColumn({ ...binaryUuidColumn, name: 'roleId' })
  roleId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @ManyToOne(() => Role, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'roleId' })
  role: Role;
}
