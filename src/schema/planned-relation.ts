import { BusinessError } from '../common/errors/business-error.js';
import { assertUserTable, requireTable } from '../registry/schema-store.js';
import {
  aliasOf,
  referenceOf,
  type PlannedRelation,
  type SchemaOverview,
  type StoredRelation,
  type StoredTable,
} from '../registry/table-definition.js';
import { keyTypeOf } from './planned-column.js';

/** Checks a new relation against the registry (ADR-0009 point 10). The database is checked apart. */
export function planRelation(
  schema: SchemaOverview,
  input: PlannedRelation,
): PlannedRelation {
  const many = requireTable(schema, input.manyTable);
  const one = requireTable(schema, input.oneTable);
  assertUserTable(many);
  const column = many.columns.find(
    (candidate) =>
      candidate.name === input.manyColumn && !candidate.isPrimaryKey,
  );
  if (column === undefined) {
    throw new BusinessError(
      'COLUMN_NOT_FOUND',
      `${many.name} has no registered column ${input.manyColumn} that can hold a foreign key`,
    );
  }
  if (referenceOf(many, column.name) !== undefined) {
    throw new BusinessError(
      'DUPLICATE_RECORD',
      `${many.name}.${column.name} already has a relation`,
    );
  }
  const keyType = keyTypeOf(one);
  if (column.type !== keyType) {
    throw new BusinessError(
      'INVALID_RECORD',
      `many_column: a reference to ${one.name} must be a ${keyType} column`,
    );
  }
  if (input.oneAlias !== null) {
    assertAliasIsFree(one, input.oneAlias, null);
  }
  return input;
}

/** Checks a new alias for a registered relation. */
export function planAlias(
  schema: SchemaOverview,
  relation: StoredRelation,
  alias: string | null,
): void {
  assertUserTable(requireTable(schema, relation.manyTable));
  if (alias !== null) {
    assertAliasIsFree(requireTable(schema, relation.oneTable), alias, relation);
  }
}

function assertAliasIsFree(
  table: StoredTable,
  alias: string,
  ignored: StoredRelation | null,
): void {
  if (table.columns.some((column) => column.name === alias)) {
    throw new BusinessError(
      'INVALID_RECORD',
      `one_alias: ${table.name} already has a column named ${alias}`,
    );
  }
  const holder = aliasOf(table, alias);
  if (holder !== undefined && holder.id !== ignored?.id) {
    throw new BusinessError(
      'DUPLICATE_RECORD',
      `${table.name} already has a field named ${alias}`,
    );
  }
}

export function findRelationById(
  schema: SchemaOverview,
  id: string,
): StoredRelation {
  for (const table of schema.values()) {
    const relation = table.relations.find((candidate) => candidate.id === id);
    if (relation !== undefined) {
      return relation;
    }
  }
  throw new BusinessError('RECORD_NOT_FOUND', `Record not found: ${id}`);
}
