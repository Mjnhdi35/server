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

export type CoreCradle = {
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

/** The registrations every entry point shares. Each resolver names what it needs from the cradle. */
export function coreRegistrations(env: Env) {
  return {
    env: asValue(env),
    knex: asFunction(({ env }: CoreCradle) => createKnex(env))
      .singleton()
      .disposer((knex) => knex.destroy()),
    redis: asFunction(({ env }: CoreCradle) => new Redis(env.REDIS_URL))
      .singleton()
      .disposer(async (redis) => {
        await redis.quit();
      }),
    lock: asFunction(
      ({ redis }: CoreCradle) => new RegistryLock(redis),
    ).singleton(),
    store: asFunction(
      ({ knex, redis }: CoreCradle) => new SchemaStore(knex, redis),
    ).singleton(),
    engine: asFunction(
      ({ knex, lock, store }: CoreCradle) =>
        new ChangesetEngine(knex, lock, store),
    ).singleton(),
    document: asFunction(() => loadBootstrapDocument()).singleton(),
    tableBuilder: asFunction(
      ({ knex }: CoreCradle) => new TableBuilder(knex),
    ).singleton(),
    registryWriter: asFunction(
      ({ knex, store, engine }: CoreCradle) =>
        new RegistryWriter(knex, store, engine),
    ).singleton(),
    bootstrapService: asFunction(
      ({ knex, lock, document, tableBuilder, registryWriter }: CoreCradle) =>
        new BootstrapService(
          knex,
          lock,
          document,
          tableBuilder,
          registryWriter,
        ),
    ).singleton(),
  };
}

/** Wires the core without a framework. `dispose` closes the database and Redis connections. */
export function createCore(env: Env): AwilixContainer<CoreCradle> {
  const container = createContainer<CoreCradle>({ strict: true });
  container.register(coreRegistrations(env));
  return container;
}
