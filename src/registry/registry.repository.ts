import type { DataSource, EntityManager } from 'typeorm';
import { z } from 'zod';
import { LOGICAL_COLUMN_TYPES } from './column-type.js';
import type { PlannedColumn, RegisteredTable } from './table-definition.js';

const flagSchema = z
  .union([z.literal(0), z.literal(1)])
  .transform((value) => value === 1);

const tableRowSchema = z.object({
  name: z.string(),
  description: z.string().nullable(),
  is_system: flagSchema,
  version: z.number().int(),
});

const columnRowSchema = z
  .object({
    table_name: z.string(),
    name: z.string(),
    column_type: z.enum(LOGICAL_COLUMN_TYPES),
    is_required: flagSchema,
    is_unique: flagSchema,
    is_primary_key: flagSchema,
    is_auto_increment: flagSchema,
    reference_table: z.string().nullable(),
    reference_column: z.string().nullable(),
    position: z.number().int(),
  })
  .refine(
    (row) => (row.reference_table === null) === (row.reference_column === null),
    { message: 'reference_table and reference_column must be set together' },
  );

export class RegistryRepository {
  constructor(private readonly dataSource: DataSource) {}

  async loadTables(
    manager: EntityManager = this.dataSource.manager,
  ): Promise<RegisteredTable[]> {
    const tableRows = z
      .array(tableRowSchema)
      .parse(
        await manager.query(
          'SELECT name, description, is_system, version FROM table_registry ORDER BY name',
        ),
      );
    const columnRows = z.array(columnRowSchema).parse(
      await manager.query(
        `SELECT t.name AS table_name, c.name, c.column_type, c.is_required, c.is_unique,
                  c.is_primary_key, c.is_auto_increment, c.reference_table, c.reference_column, c.position
             FROM column_registry c
             JOIN table_registry t ON t.id = c.table_id
            ORDER BY t.name, c.position`,
      ),
    );

    return tableRows.map((table) => ({
      name: table.name,
      description: table.description,
      isSystem: table.is_system,
      version: table.version,
      columns: columnRows
        .filter((column) => column.table_name === table.name)
        .map(toPlannedColumn),
    }));
  }

  async insertTableRow(
    manager: EntityManager,
    table: {
      name: string;
      description: string | null;
      isSystem: boolean;
      version: number;
    },
  ): Promise<void> {
    await manager.query(
      'INSERT INTO table_registry (name, description, is_system, version) VALUES (?, ?, ?, ?)',
      [table.name, table.description, table.isSystem ? 1 : 0, table.version],
    );
  }

  async insertColumnRow(
    manager: EntityManager,
    tableName: string,
    column: PlannedColumn,
  ): Promise<void> {
    await manager.query(
      `INSERT INTO column_registry
         (table_id, name, column_type, is_required, is_unique, is_primary_key, is_auto_increment,
          reference_table, reference_column, position)
       VALUES ((SELECT id FROM table_registry WHERE name = ?), ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        tableName,
        column.name,
        column.type,
        column.isRequired ? 1 : 0,
        column.isUnique ? 1 : 0,
        column.isPrimaryKey ? 1 : 0,
        column.isAutoIncrement ? 1 : 0,
        column.references?.table ?? null,
        column.references?.column ?? null,
        column.position,
      ],
    );
  }

  async bumpTableVersion(
    manager: EntityManager,
    tableName: string,
  ): Promise<void> {
    await manager.query(
      'UPDATE table_registry SET version = version + 1 WHERE name = ?',
      [tableName],
    );
  }

  async recordPendingChangeset(name: string): Promise<void> {
    await this.dataSource.query(
      "INSERT INTO changeset_log (name, status) VALUES (?, 'pending')",
      [name],
    );
  }

  async markChangeset(
    name: string,
    status: 'applied' | 'failed',
    errorMessage: string | null,
  ): Promise<void> {
    await this.dataSource.query(
      'UPDATE changeset_log SET status = ?, error_message = ? WHERE name = ?',
      [status, errorMessage, name],
    );
  }
}

function toPlannedColumn(row: z.infer<typeof columnRowSchema>): PlannedColumn {
  return {
    name: row.name,
    type: row.column_type,
    isRequired: row.is_required,
    isUnique: row.is_unique,
    isPrimaryKey: row.is_primary_key,
    isAutoIncrement: row.is_auto_increment,
    position: row.position,
    ...(row.reference_table !== null && row.reference_column !== null
      ? {
          references: {
            table: row.reference_table,
            column: row.reference_column,
            onDelete: 'cascade' as const,
          },
        }
      : {}),
  };
}
