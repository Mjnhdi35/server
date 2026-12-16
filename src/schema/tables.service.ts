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
  assertColumnsInDatabase,
  assertTableInDatabase,
} from './database-tables.js';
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
    const { name, description } = input;
    const table = findTableById(await this.store.load(), id);
    assertUserTable(table);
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
    if (description !== undefined) {
      await this.knex(SYSTEM_TABLES.table)
        .where({ id })
        .update({ description });
      await this.store.invalidate();
    }
  }

  /** Removes the registry rows only. The physical table and its records stay. */
  async remove(id: string): Promise<void> {
    await this.engine.change((schema) => {
      const table = findTableById(schema, id);
      assertUserTable(table);
      const referrer = [...schema.values()].find(
        (other) =>
          other.name !== table.name &&
          other.columns.some(
            (column) => column.references?.table === table.name,
          ),
      );
      if (referrer !== undefined) {
        throw new BusinessError(
          'TABLE_REFERENCED',
          `${referrer.name} has a column that references ${table.name}`,
        );
      }
      return { kind: 'dropTable', tableName: table.name };
    });
  }

  private defineCreate(input: CreateTableInput): DefineOperation {
    return async (schema) => {
      await this.assertCanRegister(schema, input.name);
      const columns = input.columns.map((column, index) =>
        planColumn(schema, input.name, input.key_type, column, index + 1),
      );
      await assertColumnsInDatabase(this.knex, input.name, [
        'id',
        ...columns.map((column) => column.name),
      ]);
      return {
        kind: 'createTable',
        table: {
          name: input.name,
          description: input.description,
          isSystem: false,
          columns: [idColumn(input.key_type), ...columns],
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
