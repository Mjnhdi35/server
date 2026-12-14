import type { DataSource } from 'typeorm';
import { bootstrapRegistry } from '../../src/registry/bootstrap-registry.js';
import { RegistryChangesetEngine } from '../../src/registry/changeset-engine.js';
import { RegistryRepository } from '../../src/registry/registry.repository.js';
import {
  connectRegistryTestDatabase,
  dropEveryTable,
  tableNames,
} from './support/registry-database.js';

describe('bootstrap of the registry against MySQL (integration)', () => {
  let dataSource: DataSource;
  let repository: RegistryRepository;
  let engine: RegistryChangesetEngine;

  beforeAll(async () => {
    dataSource = await connectRegistryTestDatabase();
    repository = new RegistryRepository(dataSource);
    engine = new RegistryChangesetEngine(dataSource, repository);
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await dropEveryTable(dataSource);
  });

  it('creates the registry tables in an empty database, and each describes itself', async () => {
    const result = await bootstrapRegistry(repository, engine);

    expect(result.status).toBe('applied');
    const names = ['changeset_log', 'column_registry', 'table_registry'];
    expect((await tableNames(dataSource)).toSorted()).toEqual(names);
    expect(
      (await repository.loadTables()).map((table) => table.name).toSorted(),
    ).toEqual(names);
  });

  it('changes nothing when it runs again', async () => {
    await bootstrapRegistry(repository, engine);

    expect(await bootstrapRegistry(repository, engine)).toEqual({
      status: 'up-to-date',
    });
  });
});
