import {
  Inject,
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { Knex } from 'knex';
import { z } from 'zod';
import { BusinessError } from '../common/errors/business-error.js';
import { KNEX } from '../database/knex.js';
import { REDIS_CLIENT } from '../redis/redis.constants.js';
import {
  columnRowSchema,
  relationRowSchema,
  tableRowSchema,
  toStoredTable,
} from './registry-row.js';
import type { SchemaOverview, StoredTable } from './table-definition.js';
import { SYSTEM_TABLES } from './system-tables.js';

const SCHEMA_CHANGED_CHANNEL = 'registry:schema-changed';

/** Holds every registered table in memory. Each request reads table definitions from here. */
@Injectable()
export class SchemaStore implements OnModuleInit, OnModuleDestroy {
  private current: Promise<SchemaOverview> | undefined;
  private subscriber: Redis | undefined;

  constructor(
    @Inject(KNEX) private readonly knex: Knex,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async get(): Promise<SchemaOverview> {
    const loading = (this.current ??= this.load());
    try {
      return await loading;
    } catch (error) {
      if (this.current === loading) {
        this.current = undefined;
      }
      throw error;
    }
  }

  /** Reads the registry itself. A schema change needs this, because the copy can be stale. */
  async load(): Promise<SchemaOverview> {
    if (!(await this.isInitialized())) {
      throw new BusinessError(
        'REGISTRY_NOT_INITIALIZED',
        'The table registry is not initialized',
      );
    }
    const tables = z
      .array(tableRowSchema)
      .parse(await this.knex(SYSTEM_TABLES.table).orderBy('name'));
    const columns = z
      .array(columnRowSchema)
      .parse(
        await this.knex(`${SYSTEM_TABLES.column} as c`)
          .join(`${SYSTEM_TABLES.table} as t`, 't.id', 'c.table_id')
          .select('c.*', 't.name as table_name')
          .orderBy('c.position'),
      );
    const relations = z
      .array(relationRowSchema)
      .parse(await this.knex(SYSTEM_TABLES.relation).orderBy('id'));
    return new Map(
      tables.map((table) => [
        table.name,
        toStoredTable(
          table,
          columns.filter((column) => column.tableName === table.name),
          relations,
        ),
      ]),
    );
  }

  isInitialized(): Promise<boolean> {
    return this.knex.schema.hasTable(SYSTEM_TABLES.table);
  }

  async invalidate(): Promise<void> {
    this.current = undefined;
    await this.redis.publish(SCHEMA_CHANGED_CHANNEL, '');
  }

  async onModuleInit(): Promise<void> {
    const drop = (): void => {
      this.current = undefined;
    };
    this.subscriber = this.redis.duplicate();
    this.subscriber.on('message', drop);
    // A message sent while the connection was down is lost, so a new connection starts clean.
    this.subscriber.on('ready', drop);
    await this.subscriber.subscribe(SCHEMA_CHANGED_CHANNEL);
  }

  async onModuleDestroy(): Promise<void> {
    await this.subscriber?.quit();
  }
}

export function requireTable(
  schema: SchemaOverview,
  name: string,
): StoredTable {
  const table = schema.get(name);
  if (table === undefined) {
    throw new BusinessError('TABLE_NOT_FOUND', `Table not found: ${name}`);
  }
  return table;
}

export function assertUserTable(table: StoredTable): void {
  if (table.isSystem) {
    throw new BusinessError(
      'SYSTEM_TABLE',
      `${table.name} is a system table and cannot be changed`,
    );
  }
}
