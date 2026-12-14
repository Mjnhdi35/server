import { access, readFile } from 'node:fs/promises';
import { DataSource } from 'typeorm';
import { envSchema, type Env } from '../../../src/config/env.schema.js';
import { buildDataSourceOptions } from '../../../src/database/database.options.js';
import { bootstrapDocumentSchema } from '../../../src/registry/bootstrap-document.schema.js';
import { RegistryChangesetEngine } from '../../../src/registry/changeset-engine.js';
import { planChangeset } from '../../../src/registry/plan-changeset.js';
import { RegistryRepository } from '../../../src/registry/registry.repository.js';

export const REGISTRY_TEST_DATABASE = 'registry_it';

export async function loadTestEnvironment(): Promise<Env> {
  const envFile = `.env.${process.env.APP_ENV ?? 'local'}`;
  const hasEnvFile = await access(envFile).then(
    () => true,
    () => false,
  );
  if (hasEnvFile) {
    process.loadEnvFile(envFile);
  }
  return envSchema.parse(process.env);
}

export async function connectRegistryTestDatabase(): Promise<DataSource> {
  const env = await loadTestEnvironment();
  const dataSource = new DataSource(
    buildDataSourceOptions({ ...env, DB_NAME: REGISTRY_TEST_DATABASE }),
  );
  await dataSource.initialize();
  return dataSource;
}

export async function resetRegistryWithSystemTables(
  dataSource: DataSource,
): Promise<void> {
  await dropEveryTable(dataSource);
  const text = await readFile(
    new URL(
      '../../../src/registry/bootstrap/system-tables.json',
      import.meta.url,
    ),
    'utf8',
  );
  const document = bootstrapDocumentSchema.parse(JSON.parse(text));
  const plan = planChangeset(document, []);
  if (plan.status !== 'planned') {
    throw new Error('system bootstrap must plan');
  }
  const engine = new RegistryChangesetEngine(
    dataSource,
    new RegistryRepository(dataSource),
  );
  await engine.apply('bootstrap', plan.operations, { logged: false });
}

export async function tableNames(dataSource: DataSource): Promise<string[]> {
  const rows: { table_name: string }[] = await dataSource.query(
    'SELECT TABLE_NAME AS table_name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()',
  );
  return rows.map((row) => row.table_name);
}

async function dropEveryTable(dataSource: DataSource): Promise<void> {
  const names = await tableNames(dataSource);
  await dataSource.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const name of names) {
    await dataSource.query(`DROP TABLE IF EXISTS \`${name}\``);
  }
  await dataSource.query('SET FOREIGN_KEY_CHECKS = 1');
}
