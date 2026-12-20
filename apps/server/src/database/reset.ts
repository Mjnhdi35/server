import { z } from '@monorepo/validation';
import { loadEnv } from '../config/load-env.js';
import { dropEveryTable } from './drop-tables.js';
import { createKnex } from './knex.js';
import { migrationSource } from './migrations/index.js';

const env = await loadEnv();
// Every row is lost, so the reset is for local and CI databases only.
if (env.NODE_ENV === 'production') {
  console.error('db:reset refuses to run with NODE_ENV=production');
  process.exitCode = 1;
} else {
  const knex = createKnex(env);
  try {
    await dropEveryTable(knex);
    console.log(`Dropped every table in ${env.DB_NAME}`);
    const [, names] = z
      .tuple([z.number(), z.array(z.string())])
      .parse(await knex.migrate.latest({ migrationSource }));
    console.log(`Applied: ${names.join(', ')}`);
  } finally {
    await knex.destroy();
  }
}
