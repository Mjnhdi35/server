import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { TableRegistry } from './table-registry.entity.js';

@Entity('column_registry')
@Unique('UQ_column_registry_table_name', ['tableId', 'name'])
@Unique('UQ_column_registry_table_position', ['tableId', 'position'])
export class ColumnRegistry {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Column({ type: 'bigint', unsigned: true, name: 'table_id' })
  tableId: string;

  @ManyToOne(() => TableRegistry, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'table_id' })
  table: TableRegistry;

  @Column({ type: 'varchar', length: 64 })
  name: string;

  @Column({ type: 'varchar', length: 32, name: 'column_type' })
  columnType: string;

  @Column({ type: 'boolean', name: 'is_required', default: false })
  isRequired: boolean;

  @Column({ type: 'boolean', name: 'is_unique', default: false })
  isUnique: boolean;

  @Column({ type: 'int' })
  position: number;
}
