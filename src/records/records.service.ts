import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { BusinessError } from '../common/errors/business-error.js';
import { isMysqlDuplicateEntry } from '../database/mysql-errors.js';
import { assertRegistryInitialized } from '../registry/registry-availability.js';
import { RegistryCache } from '../registry/registry-cache.js';
import { RegistryRepository } from '../registry/registry.repository.js';
import type {
  PlannedColumn,
  RegisteredTable,
} from '../registry/table-definition.js';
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

const listQuerySchema = z.object({
  limit: z.string().regex(/^\d+$/).optional(),
  after: z.string().regex(ID_PATTERN).optional(),
  filter: z.record(z.string(), z.string()).optional(),
});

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
  ) {}

  async create(tableName: string, body: unknown): Promise<RecordRow> {
    const { table, primaryKey } = await this.target(tableName);
    const values = this.validate(table, 'create', body);
    const id = await this.write(() => this.records.insert(table, values));
    return this.getRow(table, primaryKey, id);
  }

  async get(tableName: string, id: string): Promise<RecordRow> {
    const { table, primaryKey } = await this.target(tableName);
    return this.getRow(table, primaryKey, parseId(id));
  }

  async list(tableName: string, query: unknown): Promise<RecordPage> {
    const { table, primaryKey } = await this.target(tableName);
    const options = listQuerySchema.safeParse(query);
    if (!options.success) {
      throw new BusinessError(
        'INVALID_QUERY',
        'The query string is not valid',
        422,
      );
    }
    const limit = pageSize(options.data.limit);
    const filter = this.filterFrom(table, options.data.filter ?? {});
    const page: ListPage = {
      afterId: options.data.after ?? null,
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
    const { table, primaryKey } = await this.target(tableName);
    const recordId = parseId(id);
    const values = this.validate(table, 'update', body);
    await this.getRow(table, primaryKey, recordId);
    await this.write(() =>
      this.records.update(table, primaryKey, recordId, values),
    );
    return this.getRow(table, primaryKey, recordId);
  }

  async remove(tableName: string, id: string): Promise<void> {
    const { table, primaryKey } = await this.target(tableName);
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
    const parsed = buildRecordSchema(table, mode).safeParse(body);
    if (!parsed.success) {
      throw new BusinessError(
        'INVALID_RECORD',
        parsed.error.issues
          .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`)
          .join('; '),
        422,
      );
    }
    const values: Record<string, RecordValue> = {};
    for (const [name, value] of Object.entries(parsed.data)) {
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
