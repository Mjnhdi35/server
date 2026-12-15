import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { bootstrapDocumentSchema } from './bootstrap-document.schema.js';
import systemTables from './bootstrap/system-tables.json' with { type: 'json' };
import type { ChangesetEngine } from './changeset-engine.js';
import type { ChangesetOperation } from './changeset-operation.js';
import type { SchemaStore } from './schema-store.js';
import type { PlannedColumn, SchemaOverview } from './table-definition.js';

/** Creates the system tables and columns that are missing. Returns how many it created. */
export async function bootstrapRegistry(
  store: SchemaStore,
  engine: ChangesetEngine,
): Promise<number> {
  const isInitialized = await store.isInitialized();
  const operations = missingSystemTables(
    isInitialized ? await store.load() : new Map(),
  );
  if (operations.length > 0) {
    // The first run creates changeset_log itself, so it cannot be recorded there.
    await engine.apply(`bootstrap:${randomUUID()}`, operations, {
      logged: isInitialized,
    });
    await store.invalidate();
  }
  return operations.length;
}

function missingSystemTables(registered: SchemaOverview): ChangesetOperation[] {
  const { tables } = bootstrapDocumentSchema.parse(systemTables);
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
