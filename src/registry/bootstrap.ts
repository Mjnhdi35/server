import { Redis } from 'ioredis';
import { loadEnv } from '../config/load-env.js';
import { createKnex } from '../database/knex.js';
import { bootstrapRegistry } from './bootstrap-registry.js';
import { ChangesetEngine } from './changeset-engine.js';
import { REGISTRY_CHANGESET_LOCK, RegistryLock } from './registry-lock.js';
import { SchemaStore } from './schema-store.js';

const env = await loadEnv();
const redis = new Redis(env.REDIS_URL);
const knex = createKnex(env);
try {
  const store = new SchemaStore(knex, redis);
  const lock = new RegistryLock(redis);
  const outcome = await lock.runExclusive(
    REGISTRY_CHANGESET_LOCK.key,
    REGISTRY_CHANGESET_LOCK.ttlMs,
    () =>
      bootstrapRegistry(knex, store, new ChangesetEngine(knex, lock, store)),
  );
  if (outcome.status === 'busy') {
    throw new Error('Another schema change is running; retry later');
  }
  console.log(
    outcome.value === 0
      ? 'Registry is up to date'
      : `Registry bootstrapped: ${outcome.value} operations`,
  );
} finally {
  await knex.destroy();
  await redis.quit();
}
