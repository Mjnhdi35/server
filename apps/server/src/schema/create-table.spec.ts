import knexFactory from 'knex';
import { defineUserTable } from './create-table.js';
import { createTableInputSchema } from './schema.input.js';

/** The statements Knex would send, built without a database. */
function ddlFor(body: unknown): string {
  const input = createTableInputSchema.parse(body);
  return knexFactory({ client: 'mysql2' })
    .schema.createTable(input.name, (table) => {
      defineUserTable(table, input);
    })
    .toString();
}

describe('defineUserTable', () => {
  it('creates the key, each column with its options and the unique sets', () => {
    const sql = ddlFor({
      name: 'books',
      columns: [
        {
          name: 'title',
          column_type: 'string',
          max_length: 120,
          is_required: true,
          unique_key: 'title',
        },
        { name: 'price', column_type: 'decimal', precision: 8, scale: 3 },
        { name: 'state', column_type: 'enum', enum_values: ['new', 'used'] },
        { name: 'author_id', column_type: 'bigint' },
      ],
    });

    expect(sql).toContain('`id` bigint unsigned not null auto_increment');
    expect(sql).toContain('`title` varchar(120) not null');
    expect(sql).toContain('`price` decimal(8, 3) null');
    expect(sql).toContain("`state` enum('new', 'used') null");
    expect(sql).toContain('`author_id` bigint unsigned null');
    expect(sql).toContain('unique `unique_1`(`title`)');
  });

  it('creates a binary(16) primary key for a uuid table', () => {
    const sql = ddlFor({ name: 'books', key_type: 'uuid' });

    expect(sql).toContain('`id` binary(16) not null');
    expect(sql).toContain('primary key (`id`)');
  });
});
