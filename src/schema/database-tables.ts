import type { Knex } from 'knex';
import { BusinessError } from '../common/errors/business-error.js';
import { databaseOf } from '../database/drop-tables.js';
import type { PlannedRelation } from '../registry/table-definition.js';

/** A registry row only describes a table; a migration must have created it first. */
export async function assertTableInDatabase(
  knex: Knex,
  tableName: string,
): Promise<void> {
  if (!(await knex.schema.hasTable(tableName))) {
    throw new BusinessError(
      'TABLE_NOT_IN_DATABASE',
      `The database has no table named ${tableName}; create it with a migration first`,
    );
  }
}

export async function assertColumnsInDatabase(
  knex: Knex,
  tableName: string,
  columnNames: readonly string[],
): Promise<void> {
  const existing = Object.keys(await knex(tableName).columnInfo());
  const missing = columnNames.filter((name) => !existing.includes(name));
  if (missing.length > 0) {
    throw new BusinessError(
      'COLUMN_NOT_IN_DATABASE',
      `${tableName} has no column named ${missing.join(', ')}; create it with a migration first`,
    );
  }
}

/** A relation row only describes a foreign key; a migration must have created it first. */
export async function assertForeignKeyInDatabase(
  knex: Knex,
  relation: PlannedRelation,
): Promise<void> {
  const foreignKey: unknown = await knex('information_schema.KEY_COLUMN_USAGE')
    .where({
      TABLE_SCHEMA: databaseOf(knex),
      TABLE_NAME: relation.manyTable,
      COLUMN_NAME: relation.manyColumn,
      REFERENCED_TABLE_NAME: relation.oneTable,
      REFERENCED_COLUMN_NAME: 'id',
    })
    .first('CONSTRAINT_NAME');
  if (foreignKey === undefined) {
    throw new BusinessError(
      'RELATION_NOT_IN_DATABASE',
      `The database has no foreign key from ${relation.manyTable}.${relation.manyColumn} to ${relation.oneTable}.id; create it with a migration first`,
    );
  }
}
