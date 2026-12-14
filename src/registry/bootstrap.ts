import { Redis } from 'ioredis';
import { envSchema } from '../config/env.schema.js';
import dataSource from '../database/data-source.js';
import { bootstrapRegistry } from './bootstrap-registry.js';
import { RegistryChangesetEngine } from './changeset-engine.js';
import { REGISTRY_CHANGESET_LOCK, RegistryLock } from './registry-lock.js';
import { RegistryRepository } from './registry.repository.js';

const redis = new Redis(envSchema.parse(process.env).REDIS_URL);
try {
  await dataSource.initialize();
  const repository = new RegistryRepository(dataSource);
  const engine = new RegistryChangesetEngine(dataSource, repository);
  const outcome = await new RegistryLock(redis).runExclusive(
    REGISTRY_CHANGESET_LOCK.key,
    REGISTRY_CHANGESET_LOCK.ttlMs,
    () => bootstrapRegistry(repository, engine),
  );
  if (outcome.status === 'busy') {
    throw new Error('Another schema change is running; retry later');
  }
  console.log(
    outcome.value.status === 'applied'
      ? `Registry bootstrapped: ${outcome.value.operationCount} operations`
      : 'Registry is up to date',
  );
} finally {
  if (dataSource.isInitialized) {
    await dataSource.destroy();
  }
  await redis.quit();
}
