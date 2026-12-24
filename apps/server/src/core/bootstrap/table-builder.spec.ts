import knexFactory from 'knex';
import { loadBootstrapDocument } from './bootstrap.schema.js';
import { defineSystemTable } from './table-builder.js';

/** The statements Knex would send for one system table, built without a database. */
function ddlFor(name: string): string {
  const knex = knexFactory({ client: 'mysql2' });
  const table = loadBootstrapDocument().tables.find(
    (candidate) => candidate.name === name,
  );
  if (table === undefined) {
    throw new Error(`No system table ${name}`);
  }
  return knex.schema
    .createTable(name, (builder) => {
      defineSystemTable(knex, builder, table);
    })
    .toString();
}

describe('defineSystemTable', () => {
  it('creates defaults, lengths and unique sets from the definition', () => {
    const sql = ddlFor('roles');

    expect(sql).toContain('`id` binary(16) not null');
    expect(sql).toContain('`name` varchar(64) not null');
    expect(sql).toContain("`is_admin` boolean not null default '0'");
    expect(sql).toContain(
      '`updated_at` datetime(6) not null default CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)',
    );
    expect(sql).toContain('unique `UQ_roles_name`(`name`)');
  });

  it('limits a column to the values the definition names', () => {
    expect(ddlFor('table_permissions')).toContain(
      "check (`action` in ('read','create','update','delete'))",
    );
  });
});
