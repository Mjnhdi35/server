import type { Knex } from 'knex';
import { z } from '@monorepo/validation';

const REFERENCE_COLUMNS = ['reference_table', 'reference_column'];

const referenceRowsSchema = z.array(
  z.object({
    many_table: z.string(),
    many_column: z.string(),
    one_table: z.string(),
  }),
);

const columnRowSchema = z.object({
  id: z.coerce.string(),
  position: z.number().int(),
});

/**
 * Moves the description of each foreign key from column_registry to relation_registry (ADR-0009).
 * The registry rows that describe column_registry itself lose its two reference columns, and its
 * remaining columns are numbered again, as src/registry/bootstrap/system-tables.json lists them.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('relation_registry', (table) => {
    table.bigIncrements('id', { primaryKey: true });
    table.string('many_table', 64).notNullable();
    table.string('many_column', 64).notNullable();
    table.string('one_table', 64).notNullable();
    table.string('one_alias', 64).nullable();
    table.unique(['many_table', 'many_column'], {
      indexName: 'UQ_relation_registry_many_table_many_column',
    });
    table.unique(['one_table', 'one_alias'], {
      indexName: 'UQ_relation_registry_one_table_one_alias',
    });
  });

  const references = referenceRowsSchema.parse(
    await knex('column_registry as c')
      .join('table_registry as t', 't.id', 'c.table_id')
      .whereNotNull('c.reference_table')
      .orderBy('c.id')
      .select(
        't.name as many_table',
        'c.name as many_column',
        'c.reference_table as one_table',
      ),
  );
  if (references.length > 0) {
    await knex('relation_registry').insert(references);
  }

  const columnRegistryId = await registeredTableId(knex, 'column_registry');
  if (columnRegistryId !== null) {
    await knex('column_registry')
      .where({ table_id: columnRegistryId })
      .whereIn('name', REFERENCE_COLUMNS)
      .delete();
    const remaining = z
      .array(columnRowSchema)
      .parse(
        await knex('column_registry')
          .where({ table_id: columnRegistryId })
          .orderBy('position')
          .select('id', 'position'),
      );
    for (const [position, column] of remaining.entries()) {
      if (column.position !== position) {
        await knex('column_registry')
          .where({ id: column.id })
          .update({ position });
      }
    }
  }

  await knex.schema.alterTable('column_registry', (table) => {
    table.dropColumns(...REFERENCE_COLUMNS);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('column_registry', (table) => {
    table.string('reference_table', 255).nullable().after('is_readonly');
    table.string('reference_column', 255).nullable().after('reference_table');
  });

  const relations = referenceRowsSchema.parse(
    await knex('relation_registry').select(
      'many_table',
      'many_column',
      'one_table',
    ),
  );
  for (const relation of relations) {
    const tableId = await registeredTableId(knex, relation.many_table);
    if (tableId === null) {
      continue;
    }
    await knex('column_registry')
      .where({ table_id: tableId, name: relation.many_column })
      .update({ reference_table: relation.one_table, reference_column: 'id' });
  }

  const columnRegistryId = await registeredTableId(knex, 'column_registry');
  if (columnRegistryId !== null) {
    const { id, position } = columnRowSchema.parse(
      await knex('column_registry')
        .where({ table_id: columnRegistryId, name: 'position' })
        .first('id', 'position'),
    );
    await knex('column_registry')
      .where({ id })
      .update({ position: position + REFERENCE_COLUMNS.length });
    await knex('column_registry').insert(
      REFERENCE_COLUMNS.map((name, index) => ({
        table_id: columnRegistryId,
        name,
        column_type: 'string',
        is_required: false,
        is_unique: false,
        is_primary_key: false,
        is_auto_increment: false,
        is_hidden: false,
        is_readonly: false,
        position: position + index,
      })),
    );
  }

  const relationRegistryId = await registeredTableId(knex, 'relation_registry');
  if (relationRegistryId !== null) {
    await knex('table_registry').where({ id: relationRegistryId }).delete();
  }
  await knex.schema.dropTable('relation_registry');
}

async function registeredTableId(
  knex: Knex,
  name: string,
): Promise<string | null> {
  const row: unknown = await knex('table_registry').where({ name }).first('id');
  return row === undefined
    ? null
    : z.object({ id: z.coerce.string() }).parse(row).id;
}
