import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { Knex } from 'knex';
import {
  bootstrapDocumentSchema,
  type BootstrapDocument,
} from './bootstrap-document.schema.js';
import systemTables from './bootstrap/system-tables.json' with { type: 'json' };
import type { ChangesetEngine } from './changeset-engine.js';
import type { ChangesetOperation } from './changeset-operation.js';
import {
  assertUniqueKeysInDatabase,
  databaseColumnsOf,
  limitsFromDatabase,
  uniqueIndexesOf,
} from './database-columns.js';
import type { SchemaStore } from './schema-store.js';
import {
  relationsOf,
  type PlannedColumn,
  type PlannedRelation,
  type PlannedTable,
  type SchemaOverview,
} from './table-definition.js';

/**
 * Registers the system tables and columns that are not registered yet, and returns how many
 * operations it ran. The tables themselves are created by `pnpm run db:migrate`.
 */
export async function bootstrapRegistry(
  knex: Knex,
  store: SchemaStore,
  engine: ChangesetEngine,
): Promise<number> {
  if (!(await store.isInitialized())) {
    throw new Error(
      'The registry tables do not exist; run pnpm run db:migrate first',
    );
  }
  const registered = await store.load();
  const document = bootstrapDocumentSchema.parse(systemTables);
  const tables = await withDatabaseLimits(knex, document.tables);
  const operations = [
    ...missingSystemTables(tables, registered),
    ...softDeleteChanges(tables, registered),
    ...systemRelationChanges(document.relations, registered),
  ];
  if (operations.length > 0) {
    await engine.apply(`bootstrap:${randomUUID()}`, operations);
    await store.invalidate();
  }
  return operations.length;
}

/** The system tables of the document, each column checked against the database (ADR-0011). */
async function withDatabaseLimits(
  knex: Knex,
  tables: BootstrapDocument['tables'],
): Promise<PlannedTable[]> {
  const planned: PlannedTable[] = [];
  for (const table of tables) {
    const database = await databaseColumnsOf(knex, table.name);
    const columns = table.columns.map((column, position): PlannedColumn => ({
      ...column,
      position,
      limits: limitsFromDatabase(table.name, column, database.get(column.name)),
    }));
    assertUniqueKeysInDatabase(
      table.name,
      columns,
      await uniqueIndexesOf(knex, table.name),
    );
    planned.push({ ...table, columns });
  }
  return planned;
}

function missingSystemTables(
  tables: readonly PlannedTable[],
  registered: SchemaOverview,
): ChangesetOperation[] {
  return tables.flatMap((table): ChangesetOperation[] => {
    const { columns } = table;
    const existing = registered.get(table.name);
    if (existing === undefined) {
      return [{ kind: 'createTable', table }];
    }
    return columns.flatMap((column): ChangesetOperation[] => {
      const stored = existing.columns.find(({ name }) => name === column.name);
      if (stored === undefined) {
        return [{ kind: 'addColumn', tableName: table.name, column }];
      }
      // A column added later takes the place after the table's aliases, so places can differ.
      const { id: _, position: __, ...definition } = stored;
      const { position: ___, ...planned } = column;
      if (!isDeepStrictEqual(definition, planned)) {
        throw new Error(
          `The bootstrap changes an existing column, which is not supported: ${table.name}.${column.name}`,
        );
      }
      return [];
    });
  });
}

/** The document owns which column marks a deleted row of a system table that already exists. */
function softDeleteChanges(
  tables: readonly PlannedTable[],
  registered: SchemaOverview,
): ChangesetOperation[] {
  return tables.flatMap((table): ChangesetOperation[] => {
    const existing = registered.get(table.name);
    return existing === undefined ||
      existing.softDeleteColumn === table.softDeleteColumn
      ? []
      : [
          {
            kind: 'setSoftDeleteColumn',
            tableName: table.name,
            columnName: table.softDeleteColumn,
          },
        ];
  });
}

/** The document owns the relations of the system tables, so a changed alias is set again. */
function systemRelationChanges(
  relations: readonly PlannedRelation[],
  registered: SchemaOverview,
): ChangesetOperation[] {
  const stored = relationsOf(registered);
  return relations.flatMap((relation): ChangesetOperation[] => {
    const existing = stored.find(
      (candidate) =>
        candidate.manyTable === relation.manyTable &&
        candidate.manyColumn === relation.manyColumn,
    );
    if (existing === undefined) {
      return [{ kind: 'createRelation', relation }];
    }
    if (
      existing.oneTable !== relation.oneTable ||
      existing.onDelete !== relation.onDelete
    ) {
      throw new Error(
        `The bootstrap changes the target or delete rule of an existing relation, which is not supported: ${relation.manyTable}.${relation.manyColumn}`,
      );
    }
    return existing.oneAlias === relation.oneAlias
      ? []
      : [
          {
            kind: 'setRelationAlias',
            manyTable: relation.manyTable,
            manyColumn: relation.manyColumn,
            oneAlias: relation.oneAlias,
          },
        ];
  });
}
