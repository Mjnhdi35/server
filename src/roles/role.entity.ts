import { randomUUIDv7 } from 'node:crypto';
import {
  BeforeInsert,
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
  Unique,
} from 'typeorm';
import { binaryUuidColumn } from '../database/binary-uuid-column.js';

@Entity('roles')
@Unique('UQ_roles_name', ['name'])
export class Role {
  @PrimaryColumn(binaryUuidColumn)
  id: string;

  @Column({ type: 'varchar', length: 64 })
  name: string;

  @CreateDateColumn({ type: 'datetime', precision: 6 })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime', precision: 6 })
  updatedAt: Date;

  @BeforeInsert()
  assignUuidV7(): void {
    this.id ??= randomUUIDv7();
  }
}
