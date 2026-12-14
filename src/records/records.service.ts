import { Injectable } from '@nestjs/common';
import type { z } from 'zod';
import { BusinessError } from '../common/errors/business-error.js';
import { isMysqlDuplicateEntry } from '../database/mysql-errors.js';
import {
  assertRegistryInitialized,
  assertUserTable,
} from '../registry/registry-availability.js';
import { RegistryCache } from '../registry/registry-cache.js';
import { RegistryRepository } from '../registry/registry.repository.js';
import type {
  PlannedColumn,
  RegisteredTable,
} from '../registry/table-definition.js';
import {
  columnRegistryRowSchema,
  createTableInputSchema,
} from '../schema/schema.input.js';
import { SchemaService } from '../schema/schema.service.js';
import { isRegistryTable } from './records-permission.js';
import { parseListQuery } from './records-query.js';
import {
  buildRecordSchema,
  parseFilterValue,
  type RecordRow,
  type RecordValue,
} from './record-codec.js';
import { RecordsRepository, type ListPage } from './records.repository.js';

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const ID_PATTERN = /^\d{1,20}$/;

export type RecordPage = {
  readonly items: RecordRow[];
  readonly nextCursor: string | null;
};

@Injectable()
export class RecordsService {
  constructor(
    private readonly registry: RegistryRepository,
    private readonly records: RecordsRepository,
    private readonly cache: RegistryCache,
    private readonly schema: SchemaService,
  ) {}

  async create(tableName: string, body: unknown): Promise<RecordRow> {
    if (tableName === 'table_registry') {
      return this.createTable(body);
    }
    if (tableName === 'column_registry') {
      return this.createColumn(body);
    }
    const { table, primaryKey } = await this.target(tableName, 'write');
    const values = this.validate(table, 'create', body);
    const id = await this.write(() => this.records.insert(table, values));
    return this.getRow(table, primaryKey, id);
  }

  private async createTable(body: unknown): Promise<RecordRow> {
    const input = parseBody(createTableInputSchema, body);
    await this.schema.createTable(input, { dryRun: false });
    const { id } = await this.schema.getTable(input.name);
    return this.get('table_registry', id);
  }

  private async createColumn(body: unknown): Promise<RecordRow> {
    const { tableId, column } = parseBody(columnRegistryRowSchema, body);
    const tableName = String((await this.get('table_registry', tableId)).name);
    await this.schema.addColumn(tableName, column, { dryRun: false });
    return this.get(
      'column_registry',
      await this.registry.findColumnId(tableName, column.name),
    );
  }

  async get(tableName: string, id: string): Promise<RecordRow> {
    const { table, primaryKey } = await this.target(tableName, 'read');
    return this.getRow(table, primaryKey, parseId(id));
  }

  async list(tableName: string, query: unknown): Promise<RecordPage> {
    const { table, primaryKey } = await this.target(tableName, 'read');
    const options = parseListQuery(query);
    if (!options.ok) {
      throw new BusinessError(
        'INVALID_QUERY',
        'The query string is not valid',
        422,
      );
    }
    const limit = pageSize(options.value.limit);
    const filter = this.filterFrom(table, options.value.filter ?? {});
    const page: ListPage = {
      afterId: options.value.after ?? null,
      limit: limit + 1,
      filter,
    };
    const fetched = await this.records.list(table, primaryKey, page);
    const items = fetched.slice(0, limit);
    const last = items.at(-1);
    return {
      items,
      nextCursor:
        fetched.length > limit && last !== undefined
          ? String(last[primaryKey.name])
          : null,
    };
  }

  async update(
    tableName: string,
    id: string,
    body: unknown,
  ): Promise<RecordRow> {
    const { table, primaryKey } = await this.target(tableName, 'write');
    const recordId = parseId(id);
    const values = this.validate(table, 'update', body);
    await this.getRow(table, primaryKey, recordId);
    await this.write(() =>
      this.records.update(table, primaryKey, recordId, values),
    );
    return this.getRow(table, primaryKey, recordId);
  }

  async remove(tableName: string, id: string): Promise<void> {
    const { table, primaryKey } = await this.target(tableName, 'write');
    const deleted = await this.records.delete(table, primaryKey, parseId(id));
    if (!deleted) {
      throw new BusinessError(
        'RECORD_NOT_FOUND',
        `Record not found: ${id}`,
        404,
      );
    }
  }

  private async target(
    tableName: string,
    access: 'read' | 'write',
  ): Promise<{ table: RegisteredTable; primaryKey: PlannedColumn }> {
    await assertRegistryInitialized(this.registry);
    const table = await this.cache.getTable(tableName, () =>
      this.registry.findTable(tableName),
    );
    if (table === null) {
      throw new BusinessError(
        'TABLE_NOT_FOUND',
        `Table not found: ${tableName}`,
        404,
      );
    }
    if (access === 'write' || !isRegistryTable(tableName)) {
      assertUserTable(table);
    }
    const primaryKey = table.columns.find((column) => column.isPrimaryKey);
    if (primaryKey === undefined) {
      throw new BusinessError(
        'NO_PRIMARY_KEY',
        `Table ${tableName} has no primary key`,
        422,
      );
    }
    return { table, primaryKey };
  }

  private validate(
    table: RegisteredTable,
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

  private filterFrom(
    table: RegisteredTable,
    filter: Record<string, string>,
  ): ListPage['filter'] {
    const entries = Object.entries(filter);
    if (entries.length > 1) {
      throw new BusinessError(
        'INVALID_QUERY',
        'Only one filter is supported',
        422,
      );
    }
    const [entry] = entries;
    if (entry === undefined) {
      return null;
    }
    const [columnName, text] = entry;
    const column = table.columns.find(
      (candidate) => candidate.name === columnName,
    );
    const value =
      column === undefined ? undefined : parseFilterValue(column, text);
    if (column === undefined || value === undefined) {
      throw new BusinessError(
        'INVALID_QUERY',
        `Filter ${columnName} does not match a column`,
        422,
      );
    }
    return { column, value };
  }

  private async getRow(
    table: RegisteredTable,
    primaryKey: PlannedColumn,
    id: string,
  ): Promise<RecordRow> {
    const row = await this.records.findById(table, primaryKey, id);
    if (row === null) {
      throw new BusinessError(
        'RECORD_NOT_FOUND',
        `Record not found: ${id}`,
        404,
      );
    }
    return row;
  }

  private async write<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      if (isMysqlDuplicateEntry(error)) {
        throw new BusinessError(
          'DUPLICATE_RECORD',
          'A record with the same unique value already exists',
          409,
        );
      }
      throw error;
    }
  }
}

function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new BusinessError(
      'INVALID_RECORD',
      parsed.error.issues
        .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`)
        .join('; '),
      422,
    );
  }
  return parsed.data;
}

function parseId(id: string): string {
  if (!ID_PATTERN.test(id)) {
    throw new BusinessError(
      'INVALID_ID',
      'Record ids are positive integers',
      422,
    );
  }
  return id;
}

function pageSize(limit: string | undefined): number {
  if (limit === undefined) {
    return DEFAULT_PAGE_SIZE;
  }
  const size = Number(limit);
  if (size < 1 || size > MAX_PAGE_SIZE) {
    throw new BusinessError(
      'INVALID_QUERY',
      `limit must be between 1 and ${MAX_PAGE_SIZE}`,
      422,
    );
  }
  return size;
}
