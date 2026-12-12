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

@Entity('permissions')
@Unique('UQ_permissions_name', ['name'])
export class Permission {
  @PrimaryColumn(binaryUuidColumn)
  id: string;

  @Column({ type: 'varchar', length: 100 })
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
