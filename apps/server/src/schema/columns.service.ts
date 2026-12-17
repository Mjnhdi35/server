import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { BusinessError } from '../common/errors/business-error.js';
import { KNEX } from '../database/knex.js';
import {
  ChangesetEngine,
  type DefineOperation,
} from '../registry/changeset-engine.js';
import {
  assertUserTable,
  requireTable,
  SchemaStore,
} from '../registry/schema-store.js';
import {
  aliasOf,
  referenceOf,
  type SchemaOverview,
  type StoredColumn,
  type StoredTable,
} from '../registry/table-definition.js';
import { assertColumnsInDatabase } from './database-tables.js';
import {
  assertUniqueKeysInDatabase,
  databaseColumnsOf,
  uniqueIndexesOf,
} from '../registry/database-columns.js';
import { SYSTEM_TABLES } from '../registry/system-tables.js';
import type { ColumnFormat } from '../registry/table-definition.js';
import { planColumn } from './planned-column.js';
import type { UserColumnInput } from './schema.input.js';

@Injectable()
export class ColumnsService {
  constructor(
    @Inject(KNEX) private readonly knex: Knex,
    private readonly store: SchemaStore,
    private readonly engine: ChangesetEngine,
  ) {}

  async add(tableName: string, input: UserColumnInput): Promise<StoredTable> {
    await this.engine.change(this.defineAdd(tableName, input));
    return requireTable(await this.store.get(), tableName);
  }

  async rename(id: string, newName: string): Promise<void> {
    const { column } = findColumnById(await this.store.load(), id);
    if (column.name === newName) {
      return;
    }
    await this.engine.change(async (schema) => {
      const { table, column } = findColumnById(schema, id);
      assertChangeable(table, column);
      assertColumnNameIsFree(table, newName);
      await assertColumnsInDatabase(this.knex, table.name, [newName]);
      return {
        kind: 'renameColumn',
        tableName: table.name,
        columnName: column.name,
        newName,
      };
    });
  }

  /** Changes what the UI shows and how a value is normalized; nothing the database decides. */
  async describe(
    id: string,
    details: { label?: string | null; format?: ColumnFormat | null },
  ): Promise<void> {
    const { table, column } = findColumnById(await this.store.load(), id);
    assertChangeable(table, column);
    if (details.format != null && column.type !== 'string') {
      throw new BusinessError(
        'INVALID_RECORD',
        'format: only a string column can have a format',
      );
    }
    await this.knex(SYSTEM_TABLES.column)
      .where({ id })
      .update({ label: details.label, format: details.format });
    await this.store.invalidate();
  }

  /** Removes the registry row only. The physical column and its values stay. */
  async remove(id: string): Promise<void> {
    await this.engine.change((schema) => {
      const { table, column } = findColumnById(schema, id);
      assertChangeable(table, column);
      if (table.softDeleteColumn === column.name) {
        throw new BusinessError(
          'SOFT_DELETE_COLUMN',
          `${table.name}.${column.name} marks deleted rows; clear soft_delete_column_id first`,
        );
      }
      const relation = referenceOf(table, column.name);
      if (relation !== undefined) {
        throw new BusinessError(
          'TABLE_REFERENCED',
          `${table.name}.${column.name} holds the foreign key of relation ${relation.id}; remove that relation first`,
        );
      }
      return {
        kind: 'dropColumn',
        tableName: table.name,
        columnName: column.name,
      };
    });
  }

  private defineAdd(
    tableName: string,
    input: UserColumnInput,
  ): DefineOperation {
    return async (schema) => {
      const table = requireTable(schema, tableName);
      assertUserTable(table);
      assertColumnNameIsFree(table, input.name);
      // The engine places the column after the last field, aliases included.
      const column = planColumn(
        tableName,
        input,
        0,
        await databaseColumnsOf(this.knex, tableName),
      );
      assertUniqueKeysInDatabase(
        tableName,
        [...table.columns, column],
        await uniqueIndexesOf(this.knex, tableName),
      );
      return { kind: 'addColumn', tableName, column };
    };
  }
}

function findColumnById(
  schema: SchemaOverview,
  id: string,
): { table: StoredTable; column: StoredColumn } {
  for (const table of schema.values()) {
    const column = table.columns.find((candidate) => candidate.id === id);
    if (column !== undefined) {
      return { table, column };
    }
  }
  throw new BusinessError('COLUMN_NOT_FOUND', `Column not found: ${id}`);
}

function assertChangeable(table: StoredTable, column: StoredColumn): void {
  assertUserTable(table);
  if (column.isPrimaryKey) {
    throw new BusinessError(
      'PRIMARY_KEY_COLUMN',
      `${table.name}.${column.name} is the primary key and cannot be changed`,
    );
  }
}

function assertColumnNameIsFree(table: StoredTable, name: string): void {
  if (
    table.columns.some((column) => column.name === name) ||
    aliasOf(table, name) !== undefined
  ) {
    throw new BusinessError(
      'COLUMN_EXISTS',
      `Column already exists: ${table.name}.${name}`,
    );
  }
}
