import type { Knex } from 'knex';
import { BusinessError } from '../common/errors/business-error.js';
import { databaseOf } from '../database/drop-tables.js';
import { z } from '@monorepo/validation';
import type {
  DeleteRule,
  PlannedRelation,
} from '../registry/table-definition.js';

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

/**
 * The delete rule of the foreign key that a migration created for the relation (ADR-0010). A
 * relation only describes a foreign key, so there must be one.
 */
export async function foreignKeyDeleteRule(
  knex: Knex,
  relation: Pick<PlannedRelation, 'manyTable' | 'manyColumn' | 'oneTable'>,
): Promise<DeleteRule> {
  const row: unknown = await knex(
    'information_schema.REFERENTIAL_CONSTRAINTS as rc',
  )
    .join('information_schema.KEY_COLUMN_USAGE as k', (join) => {
      join
        .on('k.CONSTRAINT_SCHEMA', 'rc.CONSTRAINT_SCHEMA')
        .andOn('k.CONSTRAINT_NAME', 'rc.CONSTRAINT_NAME')
        .andOn('k.TABLE_NAME', 'rc.TABLE_NAME');
    })
    .where({
      'rc.CONSTRAINT_SCHEMA': databaseOf(knex),
      'k.TABLE_NAME': relation.manyTable,
      'k.COLUMN_NAME': relation.manyColumn,
      'k.REFERENCED_TABLE_NAME': relation.oneTable,
      'k.REFERENCED_COLUMN_NAME': 'id',
    })
    .first('rc.DELETE_RULE as rule');
  const rule = z.object({ rule: z.string() }).optional().parse(row)?.rule;
  switch (rule) {
    case 'CASCADE':
      return 'cascade';
    case 'SET NULL':
      return 'set_null';
    case 'RESTRICT':
    case 'NO ACTION':
      return 'restrict';
    default:
      throw new BusinessError(
        'RELATION_NOT_IN_DATABASE',
        `The database has no foreign key from ${relation.manyTable}.${relation.manyColumn} to ${relation.oneTable}.id; create it with a migration first`,
      );
  }
}
