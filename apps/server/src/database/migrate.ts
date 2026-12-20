import { z } from '@monorepo/validation';
import { loadEnv } from '../config/load-env.js';
import { createKnex } from './knex.js';
import { migrationSource } from './migrations/index.js';

const commandSchema = z.enum(['latest', 'down', 'list']);

const parsedCommand = commandSchema.safeParse(process.argv[2]);
if (!parsedCommand.success) {
  console.error('Usage: tsx src/database/migrate.ts latest|down|list');
  process.exitCode = 1;
} else {
  const knex = createKnex(await loadEnv());
  const config = { migrationSource };
  try {
    switch (parsedCommand.data) {
      case 'latest': {
        const [batch, names] = z
          .tuple([z.number(), z.array(z.string())])
          .parse(await knex.migrate.latest(config));
        console.log(
          names.length === 0
            ? 'No pending migrations'
            : `Batch ${batch} applied: ${names.join(', ')}`,
        );
        break;
      }
      case 'down': {
        const [, names] = z
          .tuple([z.number(), z.array(z.string())])
          .parse(await knex.migrate.down(config));
        console.log(
          names.length === 0
            ? 'No migration to revert'
            : `Reverted: ${names.join(', ')}`,
        );
        break;
      }
      case 'list': {
        const [completed, pending] = z
          .tuple([z.array(z.object({ name: z.string() })), z.array(z.string())])
          .parse(await knex.migrate.list(config));
        for (const { name } of completed) {
          console.log(`[X] ${name}`);
        }
        for (const name of pending) {
          console.log(`[ ] ${name}`);
        }
        break;
      }
    }
  } finally {
    await knex.destroy();
  }
}
