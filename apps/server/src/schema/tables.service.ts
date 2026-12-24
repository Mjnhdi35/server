import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { BusinessError } from '../common/errors/business-error.js';
import { KNEX } from '../database/knex.js';
import {
  ChangesetEngine,
  type SchemaChange,
} from '../registry/changeset-engine.js';
import type { ChangesetOperation } from '../registry/changeset-operation.js';
import { mysqlErrorCode } from '../database/mysql-errors.js';
import { createUserTable } from './create-table.js';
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
  databaseColumnsOf,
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

  async create(input: CreateTableInput, userId: string): Promise<StoredTable> {
    await this.engine.changeSchema((schema) =>
      this.planCreate(schema, input, userId),
    );
    return this.get(input.name);
  }

  async update(id: string, input: UpdateTableInput): Promise<void> {
    const { name, soft_delete_column_id, ...details } = input;
    const table = findTableById(await this.store.load(), id);
    assertUserTable(table);
    if (soft_delete_column_id !== undefined) {
      await this.setSoftDeleteColumn(id, soft_delete_column_id);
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
    if (Object.values(details).some((value) => value !== undefined)) {
      await this.knex(SYSTEM_TABLES.table).where({ id }).update(details);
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

  /** Checks all it can before the DDL, so a bad request leaves no changeset behind. */
  private async planCreate(
    schema: SchemaOverview,
    input: CreateTableInput,
    userId: string,
  ): Promise<SchemaChange> {
    const { name } = input;
    if (schema.has(name) || (await this.knex.schema.hasTable(name))) {
      throw tableExists(name);
    }
    if (input.soft_delete_column !== null) {
      assertSoftDeleteColumn(name, input.soft_delete_column, input.columns);
    }
    return {
      intent: { kind: 'createTable', tableName: name },
      run: async () => {
        try {
          await createUserTable(this.knex, input);
        } catch (error) {
          throw schemaError(name, error);
        }
      },
      reverse: async (error) => {
        // A table that someone else created under this name is not ours to drop.
        if (!(
          error instanceof BusinessError && error.code === 'TABLE_EXISTS'
        )) {
          await this.knex.schema.dropTableIfExists(name);
        }
      },
      describe: () => this.describeCreated(input, userId),
    };
  }

  private async describeCreated(
    input: CreateTableInput,
    userId: string,
  ): Promise<ChangesetOperation> {
    const database = await databaseColumnsOf(this.knex, input.name);
    return {
      kind: 'createTable',
      settings: {
        isSingleton: input.is_singleton,
        isHidden: input.is_hidden,
        sort: input.sort,
        createdBy: userId,
      },
      table: {
        name: input.name,
        description: input.description,
        isSystem: false,
        displayName: input.display_name,
        softDeleteColumn: input.soft_delete_column,
        columns: [
          idColumn(input.name, input.key_type, database),
          ...input.columns.map((column, index) =>
            planColumn(input.name, column, index + 1, database),
          ),
        ],
      },
    };
  }

  private async assertCanRegister(
    schema: SchemaOverview,
    name: string,
  ): Promise<void> {
    if (schema.has(name)) {
      throw tableExists(name);
    }
    await assertTableInDatabase(this.knex, name);
  }
}

function tableExists(name: string): BusinessError {
  return new BusinessError('TABLE_EXISTS', `Table already exists: ${name}`);
}

/** Turns what MySQL refuses in a table definition into an answer the client can act on. */
function schemaError(name: string, error: unknown): unknown {
  switch (mysqlErrorCode(error)) {
    case 'ER_TABLE_EXISTS_ERROR':
      return tableExists(name);
    case 'ER_TOO_LONG_KEY':
      return new BusinessError(
        'SCHEMA_CHANGE_REJECTED',
        `${name}: a unique set is too long for a MySQL index`,
      );
    case 'ER_TOO_BIG_ROWSIZE':
      return new BusinessError(
        'SCHEMA_CHANGE_REJECTED',
        `${name}: the columns are too large for one MySQL row`,
      );
    default:
      return error;
  }
}

export function findTableById(schema: SchemaOverview, id: string): StoredTable {
  const table = [...schema.values()].find((candidate) => candidate.id === id);
  if (table === undefined) {
    throw new BusinessError('TABLE_NOT_FOUND', `Table not found: ${id}`);
  }
  return table;
}
