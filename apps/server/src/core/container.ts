import {
  asFunction,
  asValue,
  createContainer,
  type AwilixContainer,
} from 'awilix';
import { Redis } from 'ioredis';
import type { Knex } from 'knex';
import type { Env } from '../config/env.schema.js';
import { createKnex } from '../database/knex.js';
import { ChangesetEngine } from '../registry/changeset-engine.js';
import { RegistryLock } from '../registry/registry-lock.js';
import { SchemaStore } from '../registry/schema-store.js';
import { BootstrapService } from './bootstrap/bootstrap.service.js';
import { loadBootstrapDocument } from './bootstrap/bootstrap.schema.js';
import type { BootstrapModel } from './bootstrap/models.js';
import { RegistryWriter } from './bootstrap/registry-writer.js';
import { TableBuilder } from './bootstrap/table-builder.js';

export type Cradle = {
  env: Env;
  knex: Knex;
  redis: Redis;
  lock: RegistryLock;
  store: SchemaStore;
  engine: ChangesetEngine;
  document: BootstrapModel;
  tableBuilder: TableBuilder;
  registryWriter: RegistryWriter;
  bootstrapService: BootstrapService;
};

/** Wires the core without a framework. `dispose` closes the database and Redis connections. */
export function createCore(env: Env): AwilixContainer<Cradle> {
  const container = createContainer<Cradle>({ strict: true });
  container.register({
    env: asValue(env),
    knex: asFunction(({ env }: Cradle) => createKnex(env))
      .singleton()
      .disposer((knex) => knex.destroy()),
    redis: asFunction(({ env }: Cradle) => new Redis(env.REDIS_URL))
      .singleton()
      .disposer(async (redis) => {
        await redis.quit();
      }),
    lock: asFunction(
      ({ redis }: Cradle) => new RegistryLock(redis),
    ).singleton(),
    store: asFunction(
      ({ knex, redis }: Cradle) => new SchemaStore(knex, redis),
    ).singleton(),
    engine: asFunction(
      ({ knex, lock, store }: Cradle) => new ChangesetEngine(knex, lock, store),
    ).singleton(),
    document: asFunction(() => loadBootstrapDocument()).singleton(),
    tableBuilder: asFunction(
      ({ knex }: Cradle) => new TableBuilder(knex),
    ).singleton(),
    registryWriter: asFunction(
      ({ knex, store, engine }: Cradle) =>
        new RegistryWriter(knex, store, engine),
    ).singleton(),
    bootstrapService: asFunction(
      ({ knex, lock, document, tableBuilder, registryWriter }: Cradle) =>
        new BootstrapService(
          knex,
          lock,
          document,
          tableBuilder,
          registryWriter,
        ),
    ).singleton(),
  });
  return container;
}
