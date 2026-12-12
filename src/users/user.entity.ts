import { randomUUIDv7 } from 'node:crypto';
import {
  BeforeInsert,
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
  Unique,
} from 'typeorm';
import { uuidBinaryTransformer } from '../database/uuid-binary.transformer.js';

@Entity('users')
@Unique('UQ_users_email', ['email'])
export class User {
  @PrimaryColumn({
    type: 'binary',
    length: 16,
    transformer: uuidBinaryTransformer,
  })
  id: string;

  @Column({ type: 'varchar', length: 255 })
  email: string;

  @CreateDateColumn({ type: 'datetime', precision: 6 })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime', precision: 6 })
  updatedAt: Date;

  @DeleteDateColumn({ type: 'datetime', precision: 6 })
  deletedAt: Date | null;

  @BeforeInsert()
  assignUuidV7(): void {
    this.id ??= randomUUIDv7();
  }
}
