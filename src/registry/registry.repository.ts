import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { z } from 'zod';
import type { ChangesetOperation } from './changeset-operation.js';
import { decodeOperations } from './changeset-operation-codec.js';
import type { PlannedColumn, StoredTable } from './table-definition.js';
import {
  columnInsertValues,
  columnRowSchema,
  tableInsertValues,
  tableRowSchema,
  toRegisteredTable,
} from './registry-row.js';

const pendingChangesetRowSchema = z.object({
  name: z.string(),
  operations: z.string(),
  ddl_done: z.number().int().nonnegative(),
});

export type PendingChangeset = {
  readonly name: string;
  readonly operations: ChangesetOperation[];
  readonly ddlDone: number;
};

export class RegistryRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  isInitialized(): Promise<boolean> {
    return this.hasPhysicalTable('table_registry');
  }

  async hasPhysicalTable(name: string): Promise<boolean> {
    const rows: unknown[] = await this.dataSource.query(
      'SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
      [name],
    );
    return rows.length > 0;
  }

  async findColumnId(tableName: string, name: string): Promise<string> {
    const rows = z.array(z.object({ id: z.coerce.string() })).parse(
      await this.dataSource.query(
        `SELECT c.id FROM column_registry c
           JOIN table_registry t ON t.id = c.table_id
          WHERE t.name = ? AND c.name = ?`,
        [tableName, name],
      ),
    );
    const [row] = rows;
    if (row === undefined) {
      throw new Error(`Column is not registered: ${tableName}.${name}`);
    }
    return row.id;
  }

  async loadTables(
    manager: EntityManager = this.dataSource.manager,
  ): Promise<StoredTable[]> {
    return this.readTables(manager, null);
  }

  async findTable(
    name: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<StoredTable | null> {
    const [table] = await this.readTables(manager, name);
    return table?.name === name ? table : null;
  }

  async insertTableRow(
    manager: EntityManager,
    table: {
      readonly name: string;
      readonly description: string | null;
      readonly isSystem: boolean;
      readonly version: number;
    },
  ): Promise<void> {
    await manager.query(
      'INSERT INTO table_registry (name, description, is_system, version) VALUES (?, ?, ?, ?)',
      tableInsertValues(table),
    );
  }

  async updateTableDescription(
    name: string,
    description: string | null,
  ): Promise<void> {
    await this.dataSource.query(
      'UPDATE table_registry SET description = ? WHERE name = ?',
      [description, name],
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
      columnInsertValues(tableName, column),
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

  async recordPendingChangeset(
    name: string,
    operationsText: string,
  ): Promise<void> {
    await this.dataSource.query(
      "INSERT INTO changeset_log (name, status, operations, ddl_done) VALUES (?, 'pending', ?, 0)",
      [name, operationsText],
    );
  }

  async markDdlDone(name: string, completedStatements: number): Promise<void> {
    await this.dataSource.query(
      'UPDATE changeset_log SET ddl_done = ? WHERE name = ?',
      [completedStatements, name],
    );
  }

  async markChangeset(
    manager: EntityManager,
    name: string,
    status: 'applied' | 'failed',
    errorMessage: string | null,
  ): Promise<void> {
    await manager.query(
      'UPDATE changeset_log SET status = ?, error_message = ? WHERE name = ?',
      [status, errorMessage, name],
    );
  }

  async findPendingChangesets(): Promise<PendingChangeset[]> {
    const rows = z
      .array(pendingChangesetRowSchema)
      .parse(
        await this.dataSource.query(
          "SELECT name, operations, ddl_done FROM changeset_log WHERE status = 'pending' ORDER BY id",
        ),
      );
    return rows.map((row) => ({
      name: row.name,
      operations: decodeOperations(row.operations),
      ddlDone: row.ddl_done,
    }));
  }

  private async readTables(
    manager: EntityManager,
    tableName: string | null,
  ): Promise<StoredTable[]> {
    const parameters = tableName === null ? [] : [tableName];
    const tableFilter = tableName === null ? '' : 'WHERE name = ?';
    const columnFilter = tableName === null ? '' : 'WHERE t.name = ?';

    const tableRows = z
      .array(tableRowSchema)
      .parse(
        await manager.query(
          `SELECT id, name, description, is_system, version FROM table_registry ${tableFilter} ORDER BY name`,
          parameters,
        ),
      );
    const columnRows = z.array(columnRowSchema).parse(
      await manager.query(
        `SELECT t.name AS table_name, c.name, c.column_type, c.is_required, c.is_unique,
                  c.is_primary_key, c.is_auto_increment, c.reference_table, c.reference_column, c.position
             FROM column_registry c
             JOIN table_registry t ON t.id = c.table_id
             ${columnFilter}
            ORDER BY t.name, c.position`,
        parameters,
      ),
    );

    return tableRows.map((table) =>
      toRegisteredTable(
        table,
        columnRows.filter((column) => column.tableName === table.name),
      ),
    );
  }
}
