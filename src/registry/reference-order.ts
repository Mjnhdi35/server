import type { PlannedTable } from './table-definition.js';

export type ReferenceOrdering =
  | { readonly status: 'ordered'; readonly tables: readonly PlannedTable[] }
  | { readonly status: 'cycle'; readonly tableNames: readonly string[] };

export function orderByReferences(
  tables: readonly PlannedTable[],
): ReferenceOrdering {
  const newNames = new Set(tables.map((table) => table.name));
  const ordered: PlannedTable[] = [];
  const placed = new Set<string>();
  let remaining = [...tables];

  while (remaining.length > 0) {
    const ready = remaining.filter((table) =>
      referencedTableNames(table).every(
        (name) =>
          name === table.name || !newNames.has(name) || placed.has(name),
      ),
    );
    if (ready.length === 0) {
      return {
        status: 'cycle',
        tableNames: remaining.map((table) => table.name),
      };
    }
    for (const table of ready) {
      ordered.push(table);
      placed.add(table.name);
    }
    remaining = remaining.filter((table) => !placed.has(table.name));
  }

  return { status: 'ordered', tables: ordered };
}

export function referencedTableNames(table: PlannedTable): string[] {
  return table.columns.flatMap((column) =>
    column.references ? [column.references.table] : [],
  );
}
