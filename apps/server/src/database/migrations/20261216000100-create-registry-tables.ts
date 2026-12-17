import type { Knex } from 'knex';

/**
 * The registry tables. src/registry/bootstrap/system-tables.json describes the same columns, and
 * `src/registry/bootstrap.ts` writes that description into the registry rows.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('table_registry', (table) => {
    table.bigIncrements('id', { primaryKey: true });
    table.string('name', 255).notNullable().unique({
      indexName: 'UQ_table_registry_name',
    });
    table.string('description', 255).nullable();
    table.boolean('is_system').notNullable();
    table.integer('version').notNullable();
  });

  await knex.schema.createTable('column_registry', (table) => {
    table.bigIncrements('id', { primaryKey: true });
    table.bigInteger('table_id').unsigned().notNullable();
    table.string('name', 255).notNullable();
    table.string('column_type', 255).notNullable();
    table.boolean('is_required').notNullable();
    table.boolean('is_unique').notNullable();
    table.boolean('is_primary_key').notNullable();
    table.boolean('is_auto_increment').notNullable();
    table.string('reference_table', 255).nullable();
    table.string('reference_column', 255).nullable();
    table.integer('position').notNullable();
    table
      .foreign('table_id', 'FK_column_registry_table_id')
      .references('id')
      .inTable('table_registry')
      .onDelete('CASCADE');
    table.unique(['table_id', 'name'], {
      indexName: 'UQ_column_registry_table_id_name',
    });
    table.unique(['table_id', 'position'], {
      indexName: 'UQ_column_registry_table_id_position',
    });
  });

  await knex.schema.createTable('changeset_log', (table) => {
    table.bigIncrements('id', { primaryKey: true });
    table.string('name', 255).notNullable().unique({
      indexName: 'UQ_changeset_log_name',
    });
    table.text('operations', 'mediumtext').notNullable();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('changeset_log');
  await knex.schema.dropTable('column_registry');
  await knex.schema.dropTable('table_registry');
}
