import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  DiscoveryService,
  MetadataScanner,
  ModulesContainer,
  NestFactory,
} from '@nestjs/core';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { configureApp } from '../common/configure-app.js';
import { IntrospectionModule } from './introspection.module.js';
import { collectProviders, collectRoutes, tokenName } from './nest-metadata.js';
import { linkRoutesToEntities, renderMarkdown } from './render-markdown.js';
import {
  findEntityMismatches,
  findRouteMismatches,
  readDatabaseColumns,
  readExpressRoutes,
  readGlobalEnhancers,
} from './runtime-sources.js';
import { collectEntities } from './typeorm-metadata.js';

const outputDirectory = process.argv[2];
if (outputDirectory === undefined) {
  console.error('Usage: node dist/introspection/dump-metadata.js <directory>');
  process.exitCode = 1;
} else {
  await dumpMetadata(outputDirectory);
}

async function dumpMetadata(directory: string): Promise<void> {
  const app = await NestFactory.create(IntrospectionModule, {
    logger: ['warn', 'error'],
  });
  try {
    configureApp(app);
    await app.init();

    const discovery = app.get(DiscoveryService);
    const dataSource = app.get(DataSource);
    const providers = collectProviders(discovery);
    const discovered = collectRoutes(discovery, app.get(MetadataScanner));
    const links = linkRoutesToEntities(
      discovered,
      providers,
      repositoryTokensOf(dataSource),
    );
    const routes = discovered.map((route, index) => ({
      ...route,
      entities: links[index]?.entities ?? [],
      directDataSourceUsers: links[index]?.directDataSourceUsers ?? [],
    }));
    const entities = collectEntities(dataSource);
    const databaseColumns = await readDatabaseColumns(dataSource);
    const entityTables = new Set(entities.map((entity) => entity.table));
    const mismatches = {
      routes: findRouteMismatches(routes, readExpressRoutes(app)),
      entities: findEntityMismatches(entities, databaseColumns),
    };
    const metadata = {
      globalEnhancers: readGlobalEnhancers(app),
      mismatches,
      routes,
      modules: [...app.get(ModulesContainer).values()].map((module) => ({
        name: module.metatype.name,
        imports: [...module.imports].map((imported) => imported.metatype.name),
        controllers: [...module.controllers.keys()].map(tokenName),
        providers: [...module.providers.keys()].map(tokenName),
        exports: [...module.exports].map(tokenName),
      })),
      providers,
      entities,
      databaseColumns,
      tablesWithoutEntity: [
        ...new Set(databaseColumns.map((column) => column.tableName)),
      ].filter((table) => !entityTables.has(table)),
    };

    await mkdir(directory, { recursive: true });
    const file = join(directory, 'runtime-metadata.json');
    await writeFile(file, `${JSON.stringify(metadata, null, 2)}\n`);
    await writeFile(
      join(directory, 'runtime-metadata.md'),
      renderMarkdown(metadata),
    );
    console.log(
      `${file}: ${routes.length} routes, ${metadata.modules.length} modules, ${metadata.providers.length} providers, ${entities.length} entities`,
    );
    const problems = [...mismatches.routes, ...mismatches.entities];
    console.log(`mismatches: ${problems.length}`);
    for (const problem of problems) {
      console.log(`- ${problem}`);
    }
  } finally {
    await app.close();
  }
}

function repositoryTokensOf(dataSource: DataSource): Map<string, string> {
  return new Map(
    dataSource.entityMetadatas.flatMap((entity) =>
      typeof entity.target === 'function'
        ? [[tokenName(getRepositoryToken(entity.target)), entity.name]]
        : [],
    ),
  );
}
