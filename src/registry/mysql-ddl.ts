import { createHash } from 'node:crypto';
import { mysqlColumnTypeFor } from './mysql-column-type.js';
import type {
  ChangesetOperation,
  PlannedColumn,
  PlannedTable,
} from './plan-changeset.js';

const MAX_IDENTIFIER_LENGTH = 64;
const TABLE_OPTIONS =
  'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci';

export function ddlStatementsFor(operation: ChangesetOperation): string[] {
  switch (operation.kind) {
    case 'createTable':
      return [createTableStatement(operation.table)];
    case 'addColumn':
      return addColumnStatements(operation.tableName, operation.column);
    case 'insertTableRow':
    case 'insertColumnRow':
    case 'bumpTableVersion':
      return [];
  }
}

function createTableStatement(table: PlannedTable): string {
  const definitions = [
    ...table.columns.map(columnDefinition),
    ...primaryKeyClauses(table),
    ...uniqueKeyClauses(table),
    ...foreignKeyClauses(table),
  ];
  return `CREATE TABLE ${quote(table.name)} (${definitions.join(', ')}) ${TABLE_OPTIONS}`;
}

function addColumnStatements(
  tableName: string,
  column: PlannedColumn,
): string[] {
  if (column.isPrimaryKey || column.isAutoIncrement || column.references) {
    throw new Error(
      `Adding a primary key, auto increment or reference to an existing table is not supported: ${tableName}.${column.name}`,
    );
  }

  const statements = [
    `ALTER TABLE ${quote(tableName)} ADD COLUMN ${columnDefinition(column)}`,
  ];
  if (column.isUnique) {
    statements.push(
      `ALTER TABLE ${quote(tableName)} ADD UNIQUE KEY ${quote(objectName('uq', [tableName, column.name]))} (${quote(column.name)})`,
    );
  }
  return statements;
}

function columnDefinition(column: PlannedColumn): string {
  const nullability = column.isRequired ? 'NOT NULL' : 'NULL';
  const autoIncrement = column.isAutoIncrement ? ' AUTO_INCREMENT' : '';
  return `${quote(column.name)} ${mysqlColumnTypeFor(column.type)} ${nullability}${autoIncrement}`;
}

function primaryKeyClauses(table: PlannedTable): string[] {
  const keyColumns = table.columns
    .filter((column) => column.isPrimaryKey)
    .map((column) => quote(column.name));
  return keyColumns.length === 0
    ? []
    : [`PRIMARY KEY (${keyColumns.join(', ')})`];
}

function uniqueKeyClauses(table: PlannedTable): string[] {
  const columnKeys = table.columns
    .filter((column) => column.isUnique)
    .map((column) => [column.name]);
  const constraintKeys = table.uniqueConstraints ?? [];
  return [...columnKeys, ...constraintKeys].map((names) => {
    const indexName = objectName('uq', [table.name, ...names]);
    return `UNIQUE KEY ${quote(indexName)} (${names.map(quote).join(', ')})`;
  });
}

function foreignKeyClauses(table: PlannedTable): string[] {
  return table.columns.flatMap((column) => {
    if (!column.references) return [];
    const constraintName = objectName('fk', [table.name, column.name]);
    return [
      `CONSTRAINT ${quote(constraintName)} FOREIGN KEY (${quote(column.name)}) REFERENCES ${quote(column.references.table)} (${quote(column.references.column)}) ON DELETE CASCADE`,
    ];
  });
}

function objectName(prefix: string, parts: readonly string[]): string {
  const fullName = [prefix, ...parts].join('_');
  if (fullName.length <= MAX_IDENTIFIER_LENGTH) return fullName;
  const digest = createHash('sha256')
    .update(fullName)
    .digest('hex')
    .slice(0, 16);
  return `${prefix}_${digest}`;
}

function quote(identifier: string): string {
  return `\`${identifier}\``;
}
