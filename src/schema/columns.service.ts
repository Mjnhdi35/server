import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { z } from 'zod';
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
import type {
  SchemaOverview,
  StoredColumn,
  StoredTable,
} from '../registry/table-definition.js';
import { assertConfirmed, planColumn } from './planned-column.js';
import type { UserColumnInput } from './schema.input.js';
import { hasRecords } from './tables.service.js';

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
    await this.engine.change((schema) => {
      const { table, column } = findColumnById(schema, id);
      assertChangeable(table, column);
      assertColumnNameIsFree(table, newName);
      return {
        kind: 'renameColumn',
        tableName: table.name,
        columnName: column.name,
        newName,
      };
    });
  }

  async remove(id: string, confirm: string | undefined): Promise<void> {
    await this.engine.change(async (schema) => {
      const { table, column } = findColumnById(schema, id);
      assertChangeable(table, column);
      if (await hasRecords(this.knex, table.name)) {
        assertConfirmed(column.name, confirm);
      }
      return {
        kind: 'dropColumn',
        tableName: table.name,
        columnName: column.name,
        foreignKey: await this.foreignKeyOf(table.name, column.name),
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
      const isRequiredReference =
        input.isRequired && input.referenceTable !== null;
      if (isRequiredReference && (await hasRecords(this.knex, tableName))) {
        throw new BusinessError(
          'TABLE_NOT_EMPTY',
          `${tableName} has records, and they have no value for a required reference`,
          409,
        );
      }
      const position =
        Math.max(...table.columns.map((column) => column.position)) + 1;
      return {
        kind: 'addColumn',
        tableName,
        column: planColumn(schema, tableName, input, position),
      };
    };
  }

  private async foreignKeyOf(
    tableName: string,
    columnName: string,
  ): Promise<string | null> {
    const row: unknown = await this.knex('information_schema.KEY_COLUMN_USAGE')
      .whereRaw('TABLE_SCHEMA = DATABASE()')
      .where({ TABLE_NAME: tableName, COLUMN_NAME: columnName })
      .whereNotNull('REFERENCED_TABLE_NAME')
      .first('CONSTRAINT_NAME as name');
    return row === undefined
      ? null
      : z.object({ name: z.string() }).parse(row).name;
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
  throw new BusinessError('COLUMN_NOT_FOUND', `Column not found: ${id}`, 404);
}

function assertChangeable(table: StoredTable, column: StoredColumn): void {
  assertUserTable(table);
  if (column.isPrimaryKey) {
    throw new BusinessError(
      'PRIMARY_KEY_COLUMN',
      `${table.name}.${column.name} is the primary key and cannot be changed`,
      409,
    );
  }
}

function assertColumnNameIsFree(table: StoredTable, name: string): void {
  if (table.columns.some((column) => column.name === name)) {
    throw new BusinessError(
      'COLUMN_EXISTS',
      `Column already exists: ${table.name}.${name}`,
      409,
    );
  }
}
