import type { Knex } from 'knex';
import {
  createdAtColumn,
  updatedAtColumn,
  uuidColumn,
} from '../schema-columns.js';

// The key names are the ones the earlier TypeORM migrations created, so a database migrated
// by them keeps the same names.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('permissions', (table) => {
    uuidColumn(table, 'id').primary();
    table.string('name', 100).notNullable().unique({
      indexName: 'UQ_permissions_name',
    });
    createdAtColumn(knex, table);
    updatedAtColumn(knex, table);
  });
  await knex.schema.createTable('roles', (table) => {
    uuidColumn(table, 'id').primary();
    table.string('name', 64).notNullable().unique({
      indexName: 'UQ_roles_name',
    });
    createdAtColumn(knex, table);
    updatedAtColumn(knex, table);
  });
  await knex.schema.createTable('role_permissions', (table) => {
    uuidColumn(table, 'roleId');
    uuidColumn(table, 'permissionId');
    table.primary(['roleId', 'permissionId']);
    table
      .foreign('roleId', 'FK_b4599f8b8f548d35850afa2d12c')
      .references('id')
      .inTable('roles')
      .onDelete('CASCADE')
      .onUpdate('NO ACTION');
    table
      .foreign('permissionId', 'FK_06792d0c62ce6b0203c03643cdd')
      .references('id')
      .inTable('permissions')
      .onDelete('CASCADE')
      .onUpdate('NO ACTION');
  });
  await knex.schema.createTable('user_roles', (table) => {
    uuidColumn(table, 'userId');
    uuidColumn(table, 'roleId');
    table.primary(['userId', 'roleId']);
    table
      .foreign('userId', 'FK_472b25323af01488f1f66a06b67')
      .references('id')
      .inTable('users')
      .onDelete('CASCADE')
      .onUpdate('NO ACTION');
    table
      .foreign('roleId', 'FK_86033897c009fcca8b6505d6be2')
      .references('id')
      .inTable('roles')
      .onDelete('CASCADE')
      .onUpdate('NO ACTION');
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('user_roles');
  await knex.schema.dropTable('role_permissions');
  await knex.schema.dropTable('roles');
  await knex.schema.dropTable('permissions');
}
