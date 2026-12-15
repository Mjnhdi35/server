import { Injectable } from '@nestjs/common';
import type { z } from 'zod';
import { BusinessError } from '../common/errors/business-error.js';
import { mysqlErrorCode } from '../database/mysql-errors.js';
import {
  assertUserTable,
  requireTable,
  SchemaStore,
} from '../registry/schema-store.js';
import type { StoredTable } from '../registry/table-definition.js';
import { ColumnsService } from '../schema/columns.service.js';
import {
  createColumnInputSchema,
  createTableInputSchema,
  updateColumnInputSchema,
  updateTableInputSchema,
} from '../schema/schema.input.js';
import { findTableById, TablesService } from '../schema/tables.service.js';
import {
  buildRecordSchema,
  type RecordRow,
  type RecordValue,
} from './record-codec.js';
import { isRegistryTable } from './records-permission.js';
import {
  describeIssues,
  parseListQuery,
  parseSelection,
} from './records-query.js';
import { RecordsRepository } from './records.repository.js';

export type RecordPage = {
  readonly items: RecordRow[];
  readonly nextCursor: string | null;
};

/**
 * Serves the records of every registered table. The registry tables are read like any other; a
 * write to one changes the physical table that the row describes.
 */
@Injectable()
export class RecordsService {
  constructor(
    private readonly schema: SchemaStore,
    private readonly records: RecordsRepository,
    private readonly tables: TablesService,
    private readonly columns: ColumnsService,
  ) {}

  async list(tableName: string, query: unknown): Promise<RecordPage> {
    const table = await this.readableTable(tableName);
    return this.records.list(
      table,
      parseListQuery(query, table, await this.schema.get()),
    );
  }

  async get(
    tableName: string,
    id: string,
    query: unknown = {},
  ): Promise<RecordRow> {
    const table = await this.readableTable(tableName);
    const selection = parseSelection(query, table, await this.schema.get());
    const record = await this.records.findById(table, parseId(id), selection);
    if (record === null) {
      throw recordNotFound(id);
    }
    return record;
  }

  async create(tableName: string, body: unknown): Promise<RecordRow> {
    if (tableName === 'table_registry') {
      const table = await this.tables.create(
        parseBody(createTableInputSchema, body),
      );
      return this.get(tableName, table.id);
    }
    if (tableName === 'column_registry') {
      return this.createColumn(body);
    }
    const table = await this.writableTable(tableName);
    const values = recordValues(table, 'create', body);
    const id = await translateErrors(this.records.insert(table, values));
    return this.get(tableName, id);
  }

  async update(
    tableName: string,
    id: string,
    body: unknown,
  ): Promise<RecordRow> {
    if (tableName === 'table_registry') {
      await this.tables.update(id, parseBody(updateTableInputSchema, body));
    } else if (tableName === 'column_registry') {
      const { name } = parseBody(updateColumnInputSchema, body);
      await this.columns.rename(id, name);
    } else {
      const table = await this.writableTable(tableName);
      const values = recordValues(table, 'update', body);
      await translateErrors(this.records.update(table, parseId(id), values));
    }
    return this.get(tableName, id);
  }

  async remove(
    tableName: string,
    id: string,
    confirm: string | undefined,
  ): Promise<void> {
    if (tableName === 'table_registry') {
      return this.tables.remove(id, confirm);
    }
    if (tableName === 'column_registry') {
      return this.columns.remove(id, confirm);
    }
    const table = await this.writableTable(tableName);
    if (!(await this.records.delete(table, parseId(id)))) {
      throw recordNotFound(id);
    }
  }

  private async createColumn(body: unknown): Promise<RecordRow> {
    const { tableId, column } = parseBody(createColumnInputSchema, body);
    const { name } = findTableById(await this.schema.get(), tableId);
    const table = await this.columns.add(name, column);
    const added = table.columns.find(
      (candidate) => candidate.name === column.name,
    );
    if (added === undefined) {
      throw new Error(`Column is not registered: ${name}.${column.name}`);
    }
    return this.get('column_registry', added.id);
  }

  private async readableTable(name: string): Promise<StoredTable> {
    const table = requireTable(await this.schema.get(), name);
    if (!isRegistryTable(name)) {
      assertUserTable(table);
    }
    return table;
  }

  private async writableTable(name: string): Promise<StoredTable> {
    const table = requireTable(await this.schema.get(), name);
    assertUserTable(table);
    return table;
  }
}

function recordValues(
  table: StoredTable,
  mode: 'create' | 'update',
  body: unknown,
): Record<string, RecordValue> {
  const parsed = parseBody(buildRecordSchema(table, mode), body);
  const values: Record<string, RecordValue> = {};
  for (const [name, value] of Object.entries(parsed)) {
    if (value !== undefined) {
      values[name] = value;
    }
  }
  return values;
}

async function translateErrors<T>(write: Promise<T>): Promise<T> {
  try {
    return await write;
  } catch (error) {
    switch (mysqlErrorCode(error)) {
      case 'ER_DUP_ENTRY':
        throw new BusinessError(
          'DUPLICATE_RECORD',
          'A record with the same unique value already exists',
          409,
        );
      case 'ER_NO_REFERENCED_ROW_2':
        throw new BusinessError(
          'REFERENCE_NOT_FOUND',
          'A referenced record does not exist',
          422,
        );
      default:
        throw error;
    }
  }
}

function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new BusinessError(
      'INVALID_RECORD',
      describeIssues(parsed.error),
      422,
    );
  }
  return parsed.data;
}

function parseId(id: string): string {
  if (!/^\d{1,20}$/.test(id)) {
    throw new BusinessError(
      'INVALID_ID',
      'Record ids are positive integers',
      422,
    );
  }
  return id;
}

function recordNotFound(id: string): BusinessError {
  return new BusinessError('RECORD_NOT_FOUND', `Record not found: ${id}`, 404);
}
