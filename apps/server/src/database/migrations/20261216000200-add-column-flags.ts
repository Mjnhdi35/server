import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('column_registry', (table) => {
    table
      .boolean('is_hidden')
      .notNullable()
      .defaultTo(false)
      .after('is_auto_increment');
    table
      .boolean('is_readonly')
      .notNullable()
      .defaultTo(false)
      .after('is_hidden');
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('column_registry', (table) => {
    table.dropColumn('is_readonly');
    table.dropColumn('is_hidden');
  });
}
