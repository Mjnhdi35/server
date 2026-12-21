import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  DiscoveryService,
  MetadataScanner,
  ModulesContainer,
  NestFactory,
} from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Knex } from 'knex';
import { configureApp } from '../common/configure-app.js';
import { KNEX } from '../database/knex.js';
import { IntrospectionModule } from './introspection.module.js';
import { collectProviders, collectRoutes, tokenName } from './nest-metadata.js';
import { renderMarkdown } from './render-markdown.js';
import {
  findRouteMismatches,
  readDatabaseColumns,
  readExpressRoutes,
  readGlobalEnhancers,
} from './runtime-sources.js';

const outputDirectory = process.argv[2];
if (outputDirectory === undefined) {
  console.error('Usage: node dist/introspection/dump-metadata.js <directory>');
  process.exitCode = 1;
} else {
  await dumpMetadata(outputDirectory);
}

async function dumpMetadata(directory: string): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(
    IntrospectionModule,
    {
      logger: ['warn', 'error'],
    },
  );
  try {
    configureApp(app);
    await app.init();

    const discovery = app.get(DiscoveryService);
    const providers = collectProviders(discovery);
    const routes = collectRoutes(discovery, app.get(MetadataScanner));
    const routeMismatches = findRouteMismatches(routes, readExpressRoutes(app));
    const metadata = {
      globalEnhancers: readGlobalEnhancers(app),
      routeMismatches,
      routes,
      modules: [...app.get(ModulesContainer).values()].map((module) => ({
        name: module.metatype.name,
        imports: [...module.imports].map((imported) => imported.metatype.name),
        controllers: [...module.controllers.keys()].map(tokenName),
        providers: [...module.providers.keys()].map(tokenName),
        exports: [...module.exports].map(tokenName),
      })),
      providers,
      databaseColumns: await readDatabaseColumns(app.get<Knex>(KNEX)),
    };

    await mkdir(directory, { recursive: true });
    const file = join(directory, 'runtime-metadata.json');
    await writeFile(file, `${JSON.stringify(metadata, null, 2)}\n`);
    await writeFile(
      join(directory, 'runtime-metadata.md'),
      renderMarkdown(metadata),
    );
    console.log(
      `${file}: ${routes.length} routes, ${metadata.modules.length} modules, ${metadata.providers.length} providers`,
    );
    console.log(`route mismatches: ${routeMismatches.length}`);
    for (const problem of routeMismatches) {
      console.log(`- ${problem}`);
    }
  } finally {
    await app.close();
  }
}
