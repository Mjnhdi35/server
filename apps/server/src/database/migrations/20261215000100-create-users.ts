import type { Knex } from 'knex';
import {
  createdAtColumn,
  updatedAtColumn,
  uuidColumn,
} from '../schema-columns.js';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('users', (table) => {
    uuidColumn(table, 'id').primary();
    table.string('email', 255).notNullable().unique({
      indexName: 'UQ_users_email',
    });
    table.string('passwordHash', 255).nullable();
    createdAtColumn(knex, table);
    updatedAtColumn(knex, table);
    table.datetime('deletedAt', { precision: 6 }).nullable();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('users');
}
