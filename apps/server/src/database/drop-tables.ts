import type { Knex } from 'knex';
import { z } from '@monorepo/validation';

export function databaseOf(knex: Knex): string {
  const client: unknown = knex.client;
  if (!isMysqlClient(client)) {
    throw new Error('the knex client does not expose the database name');
  }
  const database: unknown = client.database();
  return z.string().min(1).parse(database);
}

export async function tableNames(knex: Knex): Promise<string[]> {
  return knex('information_schema.TABLES')
    .where('TABLE_SCHEMA', databaseOf(knex))
    .orderBy('TABLE_NAME')
    .pluck('TABLE_NAME');
}

export async function columnNames(
  knex: Knex,
  tableName: string,
): Promise<string[]> {
  return knex('information_schema.COLUMNS')
    .where('TABLE_SCHEMA', databaseOf(knex))
    .where({ TABLE_NAME: tableName })
    .orderBy('ORDINAL_POSITION')
    .pluck('COLUMN_NAME');
}

/** Drops every table of the connected database, foreign keys first so the order does not matter. */
export async function dropEveryTable(knex: Knex): Promise<void> {
  const foreignKeys = z
    .array(z.object({ tableName: z.string(), keyName: z.string() }))
    .parse(
      await knex('information_schema.REFERENTIAL_CONSTRAINTS')
        .where('CONSTRAINT_SCHEMA', databaseOf(knex))
        .select('TABLE_NAME as tableName', 'CONSTRAINT_NAME as keyName'),
    );
  for (const { tableName, keyName } of foreignKeys) {
    await knex.schema.alterTable(tableName, (table) => {
      table.dropForeign([], keyName);
    });
  }
  for (const name of await tableNames(knex)) {
    await knex.schema.dropTable(name);
  }
}

function isMysqlClient(client: unknown): client is { database(): unknown } {
  return (
    typeof client === 'object' &&
    client !== null &&
    'database' in client &&
    typeof client.database === 'function'
  );
}
