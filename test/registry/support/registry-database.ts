import { PasswordHasher } from '@nestjs/authentication';
import { AccessCache } from '../../../src/access/access-cache.js';
import { AccessRepository } from '../../../src/access/access.repository.js';
import { TableAccess } from '../../../src/access/table-access.js';
import { RoleWriter } from '../../../src/records/writers/role.writer.js';
import { TablePermissionWriter } from '../../../src/records/writers/table-permission.writer.js';
import { UserRoleWriter } from '../../../src/records/writers/user-role.writer.js';
import { UserWriter } from '../../../src/records/writers/user.writer.js';
import { Redis } from 'ioredis';
import type { Knex } from 'knex';
import { loadEnv } from '../../../src/config/load-env.js';
import { dropEveryTable } from '../../../src/database/drop-tables.js';
import { createKnex } from '../../../src/database/knex.js';
import { migrationSource } from '../../../src/database/migrations/index.js';
import type { RecordRow } from '../../../src/records/record-codec.js';
import { RecordsRepository } from '../../../src/records/records.repository.js';
import { RecordsService } from '../../../src/records/records.service.js';
import { ColumnRegistryWriter } from '../../../src/records/writers/column-registry.writer.js';
import { RecordWriter } from '../../../src/records/writers/record.writer.js';
import { RelationRegistryWriter } from '../../../src/records/writers/relation-registry.writer.js';
import { TableRegistryWriter } from '../../../src/records/writers/table-registry.writer.js';
import { bootstrapRegistry } from '../../../src/registry/bootstrap-registry.js';
import { ChangesetEngine } from '../../../src/registry/changeset-engine.js';
import { RegistryLock } from '../../../src/registry/registry-lock.js';
import { SchemaStore } from '../../../src/registry/schema-store.js';
import { ColumnsService } from '../../../src/schema/columns.service.js';
import { RelationsService } from '../../../src/schema/relations.service.js';
import { TablesService } from '../../../src/schema/tables.service.js';

export {
  columnNames,
  dropEveryTable,
  tableNames,
} from '../../../src/database/drop-tables.js';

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
  const repository = new RecordsRepository(knex);
  const access = new TableAccess(
    new AccessRepository(knex),
    new AccessCache(redis),
  );
  const records = new RecordsService(
    store,
    repository,
    new RecordWriter(store, repository),
    new TableRegistryWriter(tables),
    new ColumnRegistryWriter(store, columns),
    new RelationRegistryWriter(new RelationsService(knex, store, engine)),
    new UserWriter(store, repository, new PasswordHasher({ logN: 10 }), access),
    new RoleWriter(store, repository, access),
    new UserRoleWriter(store, repository, access),
    new TablePermissionWriter(store, repository, access),
  );
  return { lock, store, engine, access, records };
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
  await knex.migrate.latest({ migrationSource });
  await store.invalidate();
  await bootstrapRegistry(store, engine);
}

/** Stands in for the migration that creates a user table: an id column and the given columns. */
export async function createTableInDatabase(
  knex: Knex,
  name: string,
  addColumns: (table: Knex.CreateTableBuilder) => void = () => undefined,
): Promise<void> {
  await knex.schema.createTable(name, (table) => {
    table.bigIncrements('id', { primaryKey: true });
    addColumns(table);
  });
}

export function idOf(record: RecordRow): string {
  if (typeof record.id !== 'string') {
    throw new Error('The record has no id');
  }
  return record.id;
}
