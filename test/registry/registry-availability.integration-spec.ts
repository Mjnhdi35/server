import { SchemaService } from '../../src/schema/schema.service.js';
import { RegistryLock } from '../../src/registry/registry-lock.js';
import { RegistryChangesetEngine } from '../../src/registry/changeset-engine.js';
import { Redis } from 'ioredis';
import type { DataSource } from 'typeorm';
import { BusinessError } from '../../src/common/errors/business-error.js';
import { assertRegistryInitialized } from '../../src/registry/registry-availability.js';
import { RegistryCache } from '../../src/registry/registry-cache.js';
import { RegistryRepository } from '../../src/registry/registry.repository.js';
import { RecordsRepository } from '../../src/records/records.repository.js';
import { RecordsService } from '../../src/records/records.service.js';
import {
  connectRegistryTestDatabase,
  loadTestEnvironment,
  resetRegistryWithSystemTables,
} from './support/registry-database.js';

describe('registry availability against MySQL (integration)', () => {
  let dataSource: DataSource;
  let redis: Redis;

  beforeAll(async () => {
    const env = await loadTestEnvironment();
    dataSource = await connectRegistryTestDatabase();
    redis = new Redis(env.REDIS_URL);
  });

  afterAll(async () => {
    await dataSource.destroy();
    await redis.quit();
  });

  beforeEach(async () => {
    await resetRegistryWithSystemTables(dataSource);
    await dataSource.query('SET FOREIGN_KEY_CHECKS = 0');
    await dataSource.query('DROP TABLE IF EXISTS `column_registry`');
    await dataSource.query('DROP TABLE IF EXISTS `changeset_log`');
    await dataSource.query('DROP TABLE IF EXISTS `table_registry`');
    await dataSource.query('SET FOREIGN_KEY_CHECKS = 1');
  });

  it('answers 503 REGISTRY_NOT_INITIALIZED when table_registry does not exist', async () => {
    const repository = new RegistryRepository(dataSource);

    await expect(assertRegistryInitialized(repository)).rejects.toMatchObject({
      code: 'REGISTRY_NOT_INITIALIZED',
      status: 503,
    });
  });

  it('answers 503 from the records API when the registry has not been bootstrapped', async () => {
    const registry = new RegistryRepository(dataSource);
    const cache = new RegistryCache(redis);
    const records = new RecordsService(
      registry,
      new RecordsRepository(dataSource),
      cache,
      new SchemaService(
        registry,
        new RegistryChangesetEngine(dataSource, registry),
        new RegistryLock(redis),
        cache,
      ),
    );

    await expect(records.list('books', {})).rejects.toBeInstanceOf(
      BusinessError,
    );
    await expect(records.list('books', {})).rejects.toMatchObject({
      status: 503,
    });
  });
});
