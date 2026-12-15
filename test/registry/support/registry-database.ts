import { Redis } from 'ioredis';
import type { Knex } from 'knex';
import { loadEnv } from '../../../src/config/load-env.js';
import { createKnex } from '../../../src/database/knex.js';
import type { RecordRow } from '../../../src/records/record-codec.js';
import { RecordsRepository } from '../../../src/records/records.repository.js';
import { RecordsService } from '../../../src/records/records.service.js';
import { bootstrapRegistry } from '../../../src/registry/bootstrap-registry.js';
import { ChangesetEngine } from '../../../src/registry/changeset-engine.js';
import { RegistryLock } from '../../../src/registry/registry-lock.js';
import { SchemaStore } from '../../../src/registry/schema-store.js';
import { ColumnsService } from '../../../src/schema/columns.service.js';
import { TablesService } from '../../../src/schema/tables.service.js';

const REGISTRY_TEST_DATABASE = 'registry_it';

export async function connectRegistry() {
  const env = await loadEnv();
  const knex = createKnex({ ...env, DB_NAME: REGISTRY_TEST_DATABASE });
  const redis = new Redis(env.REDIS_URL);
  return { knex, redis, ...createServices(knex, redis) };
}

/** The services of one app instance. Call it twice to act as two instances. */
export function createServices(knex: Knex, redis: Redis) {
  const lock = new RegistryLock(redis);
  const store = new SchemaStore(knex, redis);
  const engine = new ChangesetEngine(knex, lock, store);
  const tables = new TablesService(knex, store, engine);
  const columns = new ColumnsService(knex, store, engine);
  const records = new RecordsService(
    store,
    new RecordsRepository(knex),
    tables,
    columns,
  );
  return { lock, store, engine, records };
}

export type RegistryTestContext = Awaited<ReturnType<typeof connectRegistry>>;

export async function disconnect({
  knex,
  redis,
}: RegistryTestContext): Promise<void> {
  await knex.destroy();
  await redis.quit();
}

export async function resetRegistry({
  knex,
  store,
  engine,
}: RegistryTestContext): Promise<void> {
  await dropEveryTable(knex);
  await store.invalidate();
  await bootstrapRegistry(store, engine);
}

export function idOf(record: RecordRow): string {
  if (typeof record.id !== 'string') {
    throw new Error('The record has no id');
  }
  return record.id;
}

export async function tableNames(knex: Knex): Promise<string[]> {
  return knex('information_schema.TABLES')
    .whereRaw('TABLE_SCHEMA = DATABASE()')
    .orderBy('TABLE_NAME')
    .pluck('TABLE_NAME');
}

export async function columnNames(
  knex: Knex,
  tableName: string,
): Promise<string[]> {
  return knex('information_schema.COLUMNS')
    .whereRaw('TABLE_SCHEMA = DATABASE()')
    .where({ TABLE_NAME: tableName })
    .orderBy('ORDINAL_POSITION')
    .pluck('COLUMN_NAME');
}

export async function dropEveryTable(knex: Knex): Promise<void> {
  const names = await tableNames(knex);
  await knex.transaction(async (connection) => {
    await connection.raw('SET FOREIGN_KEY_CHECKS = 0');
    for (const name of names) {
      await connection.schema.dropTable(name);
    }
    await connection.raw('SET FOREIGN_KEY_CHECKS = 1');
  });
}
