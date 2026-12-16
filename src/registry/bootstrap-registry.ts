import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import {
  bootstrapDocumentSchema,
  type BootstrapDocument,
} from './bootstrap-document.schema.js';
import systemTables from './bootstrap/system-tables.json' with { type: 'json' };
import type { ChangesetEngine } from './changeset-engine.js';
import type { ChangesetOperation } from './changeset-operation.js';
import type { SchemaStore } from './schema-store.js';
import {
  relationsOf,
  type PlannedColumn,
  type PlannedRelation,
  type SchemaOverview,
} from './table-definition.js';

/**
 * Registers the system tables and columns that are not registered yet, and returns how many
 * operations it ran. The tables themselves are created by `npm run db:migrate`.
 */
export async function bootstrapRegistry(
  store: SchemaStore,
  engine: ChangesetEngine,
): Promise<number> {
  if (!(await store.isInitialized())) {
    throw new Error(
      'The registry tables do not exist; run npm run db:migrate first',
    );
  }
  const registered = await store.load();
  const document = bootstrapDocumentSchema.parse(systemTables);
  const operations = [
    ...missingSystemTables(document.tables, registered),
    ...systemRelationChanges(document.relations, registered),
  ];
  if (operations.length > 0) {
    await engine.apply(`bootstrap:${randomUUID()}`, operations);
    await store.invalidate();
  }
  return operations.length;
}

function missingSystemTables(
  tables: BootstrapDocument['tables'],
  registered: SchemaOverview,
): ChangesetOperation[] {
  return tables.flatMap((table): ChangesetOperation[] => {
    const columns: PlannedColumn[] = table.columns.map((column, position) => ({
      ...column,
      position,
    }));
    const existing = registered.get(table.name);
    if (existing === undefined) {
      return [{ kind: 'createTable', table: { ...table, columns } }];
    }
    return columns.flatMap((column): ChangesetOperation[] => {
      const stored = existing.columns.find(({ name }) => name === column.name);
      if (stored === undefined) {
        return [{ kind: 'addColumn', tableName: table.name, column }];
      }
      const { id: _, ...definition } = stored;
      if (!isDeepStrictEqual(definition, { ...column })) {
        throw new Error(
          `The bootstrap changes an existing column, which is not supported: ${table.name}.${column.name}`,
        );
      }
      return [];
    });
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
    if (existing.oneTable !== relation.oneTable) {
      throw new Error(
        `The bootstrap changes the target of an existing relation, which is not supported: ${relation.manyTable}.${relation.manyColumn}`,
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
