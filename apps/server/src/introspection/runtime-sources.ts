import type { INestApplication } from '@nestjs/common';
import { ApplicationConfig } from '@nestjs/core';
import type { Knex } from 'knex';
import { z } from '@monorepo/validation';
import { databaseOf } from '../database/drop-tables.js';
import type { RouteDescription } from './nest-metadata.js';

export type GlobalEnhancers = {
  readonly guards: readonly string[];
  readonly interceptors: readonly string[];
  readonly pipes: readonly string[];
  readonly filters: readonly string[];
};

const databaseColumnSchema = z
  .object({
    tableName: z.string(),
    columnName: z.string(),
    columnType: z.string(),
    nullable: z.enum(['YES', 'NO']),
  })
  .transform((row) => ({ ...row, nullable: row.nullable === 'YES' }));

export type DatabaseColumn = z.output<typeof databaseColumnSchema>;

const routerLayersSchema = z.array(
  z.object({
    route: z
      .object({
        path: z.string(),
        methods: z.record(z.string(), z.boolean()),
      })
      .optional(),
  }),
);

// Nest has no public accessor for the enhancers registered with useGlobal* or APP_* tokens.
export function readGlobalEnhancers(app: INestApplication): GlobalEnhancers {
  const config: unknown = Reflect.get(app, 'config');
  if (!(config instanceof ApplicationConfig)) {
    throw new Error('The application does not expose its ApplicationConfig');
  }
  const names = (enhancers: readonly object[]): string[] =>
    enhancers.map((enhancer) => enhancer.constructor.name);
  return {
    guards: names(config.getGlobalGuards()),
    interceptors: names(config.getGlobalInterceptors()),
    pipes: names(config.getGlobalPipes()),
    filters: names(config.getGlobalFilters()),
  };
}

export function readExpressRoutes(app: INestApplication): string[] {
  const express: unknown = app.getHttpAdapter().getInstance();
  if (typeof express !== 'function') {
    throw new Error('The HTTP adapter is not Express');
  }
  const router: unknown = Reflect.get(express, 'router');
  if (typeof router !== 'function') {
    throw new Error('The Express application has no router');
  }
  return routerLayersSchema
    .parse(Reflect.get(router, 'stack'))
    .flatMap(({ route }) =>
      route === undefined
        ? []
        : Object.keys(route.methods).map(
            (method) => `${method.toUpperCase()} ${route.path}`,
          ),
    );
}

export async function readDatabaseColumns(
  knex: Knex,
): Promise<DatabaseColumn[]> {
  return z
    .array(databaseColumnSchema)
    .parse(
      await knex('information_schema.COLUMNS')
        .where('TABLE_SCHEMA', databaseOf(knex))
        .orderBy(['TABLE_NAME', 'ORDINAL_POSITION'])
        .select(
          'TABLE_NAME as tableName',
          'COLUMN_NAME as columnName',
          'COLUMN_TYPE as columnType',
          'IS_NULLABLE as nullable',
        ),
    );
}

export function findRouteMismatches(
  routes: readonly RouteDescription[],
  expressRoutes: readonly string[],
): string[] {
  const discovered = routes.map((route) => `${route.httpMethod} ${route.path}`);
  return [
    ...discovered
      .filter((route) => !expressRoutes.includes(route))
      .map((route) => `${route} is in the metadata but not in Express`),
    ...expressRoutes
      .filter((route) => !discovered.includes(route))
      .map((route) => `${route} is in Express but not in the metadata`),
  ];
}
