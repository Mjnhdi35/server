import type { INestApplication } from '@nestjs/common';
import { ApplicationConfig } from '@nestjs/core';
import type { DataSource } from 'typeorm';
import { z } from 'zod';
import type { RouteDescription } from './nest-metadata.js';
import type { EntityDescription } from './typeorm-metadata.js';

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
  dataSource: DataSource,
): Promise<DatabaseColumn[]> {
  return z.array(databaseColumnSchema).parse(
    await dataSource.query(
      `SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName,
              COLUMN_TYPE AS columnType, IS_NULLABLE AS nullable
         FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
        ORDER BY TABLE_NAME, ORDINAL_POSITION`,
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

export function findEntityMismatches(
  entities: readonly EntityDescription[],
  databaseColumns: readonly DatabaseColumn[],
): string[] {
  return entities.flatMap((entity) => {
    const actual = databaseColumns.filter(
      (column) => column.tableName === entity.table,
    );
    const missing = entity.columns.flatMap((column) => {
      const stored = actual.find(
        (candidate) => candidate.columnName === column.column,
      );
      const label = `${entity.table}.${column.column}`;
      if (stored === undefined) {
        return [`${label} is in the entity but not in the database`];
      }
      if (
        stored.columnType !== column.type ||
        stored.nullable !== column.nullable
      ) {
        return [
          `${label} is ${column.type} (nullable ${column.nullable}) in the entity but ${stored.columnType} (nullable ${stored.nullable}) in the database`,
        ];
      }
      return [];
    });
    const unknown = actual
      .filter(
        (stored) =>
          !entity.columns.some((column) => column.column === stored.columnName),
      )
      .map(
        (stored) =>
          `${entity.table}.${stored.columnName} is in the database but not in the entity`,
      );
    return [...missing, ...unknown];
  });
}
