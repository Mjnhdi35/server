import type { LogicalColumnType } from './column-type.js';

export function mysqlColumnTypeFor(type: LogicalColumnType): string {
  switch (type) {
    case 'string':
      return 'varchar(255)';
    case 'integer':
      return 'int';
    case 'bigint':
      return 'bigint unsigned';
    case 'boolean':
      return 'tinyint(1)';
    case 'text':
      return 'mediumtext';
    default: {
      const unreachable: never = type;
      throw new Error(`Unknown logical column type: ${String(unreachable)}`);
    }
  }
}
