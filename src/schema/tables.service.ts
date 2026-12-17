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
import type {
  SchemaOverview,
  StoredTable,
} from '../registry/table-definition.js';
import {
  assertSoftDeleteColumn,
  assertUniqueKeysInDatabase,
  databaseColumnsOf,
  uniqueIndexesOf,
} from '../registry/database-columns.js';
import { assertTableInDatabase } from './database-tables.js';
import { idColumn, planColumn } from './planned-column.js';
import type { CreateTableInput, UpdateTableInput } from './schema.input.js';
import { SYSTEM_TABLES } from '../registry/system-tables.js';

@Injectable()
export class TablesService {
  constructor(
    @Inject(KNEX) private readonly knex: Knex,
    private readonly store: SchemaStore,
    private readonly engine: ChangesetEngine,
  ) {}

  async get(name: string): Promise<StoredTable> {
    return requireTable(await this.store.get(), name);
  }

  async create(input: CreateTableInput): Promise<StoredTable> {
    await this.engine.change(this.defineCreate(input));
    return this.get(input.name);
  }

  async update(id: string, input: UpdateTableInput): Promise<void> {
    const { name, description, label } = input;
    const table = findTableById(await this.store.load(), id);
    assertUserTable(table);
    if (input.soft_delete_column_id !== undefined) {
      await this.setSoftDeleteColumn(id, input.soft_delete_column_id);
    }
    if (name !== undefined && name !== table.name) {
      await this.engine.change(async (schema) => {
        await this.assertCanRegister(schema, name);
        return {
          kind: 'renameTable',
          tableName: findTableById(schema, id).name,
          newName: name,
        };
      });
    }
    if (description !== undefined || label !== undefined) {
      await this.knex(SYSTEM_TABLES.table)
        .where({ id })
        .update({ description, label });
      await this.store.invalidate();
    }
  }

  private async setSoftDeleteColumn(
    id: string,
    columnId: string | null,
  ): Promise<void> {
    await this.engine.change((schema) => {
      const table = findTableById(schema, id);
      assertUserTable(table);
      const column =
        columnId === null
          ? null
          : table.columns.find((candidate) => candidate.id === columnId);
      if (column === undefined) {
        throw new BusinessError(
          'SOFT_DELETE_COLUMN_INVALID',
          `${table.name} has no column ${columnId}`,
        );
      }
      if (column !== null) {
        assertSoftDeleteColumn(table.name, column.name, table.columns);
      }
      return {
        kind: 'setSoftDeleteColumn',
        tableName: table.name,
        columnName: column?.name ?? null,
      };
    });
  }

  /** Removes the registry rows only. The physical table and its records stay. */
  async remove(id: string): Promise<void> {
    await this.engine.change((schema) => {
      const table = findTableById(schema, id);
      assertUserTable(table);
      const referrer = table.relations.find(
        (relation) =>
          relation.oneTable === table.name && relation.manyTable !== table.name,
      );
      if (referrer !== undefined) {
        throw new BusinessError(
          'TABLE_REFERENCED',
          `${referrer.manyTable}.${referrer.manyColumn} references ${table.name}; remove that relation first`,
        );
      }
      return { kind: 'dropTable', tableName: table.name };
    });
  }

  private defineCreate(input: CreateTableInput): DefineOperation {
    return async (schema) => {
      await this.assertCanRegister(schema, input.name);
      const database = await databaseColumnsOf(this.knex, input.name);
      const columns = [
        idColumn(input.name, input.key_type, database),
        ...input.columns.map((column, index) =>
          planColumn(input.name, column, index + 1, database),
        ),
      ];
      assertUniqueKeysInDatabase(
        input.name,
        columns,
        await uniqueIndexesOf(this.knex, input.name),
      );
      if (input.soft_delete_column !== null) {
        assertSoftDeleteColumn(input.name, input.soft_delete_column, columns);
      }
      return {
        kind: 'createTable',
        table: {
          name: input.name,
          description: input.description,
          isSystem: false,
          label: input.label,
          softDeleteColumn: input.soft_delete_column,
          columns,
        },
      };
    };
  }

  private async assertCanRegister(
    schema: SchemaOverview,
    name: string,
  ): Promise<void> {
    if (schema.has(name)) {
      throw new BusinessError('TABLE_EXISTS', `Table already exists: ${name}`);
    }
    await assertTableInDatabase(this.knex, name);
  }
}

export function findTableById(schema: SchemaOverview, id: string): StoredTable {
  const table = [...schema.values()].find((candidate) => candidate.id === id);
  if (table === undefined) {
    throw new BusinessError('TABLE_NOT_FOUND', `Table not found: ${id}`);
  }
  return table;
}
