import { z } from '@monorepo/validation';
import { loadEnv } from '../config/load-env.js';
import { SYSTEM_TABLES } from '../registry/system-tables.js';
import { emailSchema } from '../users/email.schema.js';
import { createKnex } from './knex.js';

const parsedEmail = emailSchema.safeParse(process.argv[2]);
if (!parsedEmail.success) {
  console.error('Usage: pnpm run db:seed:admin -- <email>');
  process.exitCode = 1;
} else {
  await grantAdmin(parsedEmail.data);
}

async function grantAdmin(email: string): Promise<void> {
  const knex = createKnex(await loadEnv());
  const idRow = z.object({ id: z.instanceof(Buffer) }).optional();
  try {
    const user = idRow.parse(
      await knex(SYSTEM_TABLES.users)
        .where({ email })
        .whereNull('deleted_at')
        .first('id'),
    );
    if (user === undefined) {
      throw new Error(`No user with email ${email}. Sign up first.`);
    }
    const role = idRow.parse(
      await knex(SYSTEM_TABLES.roles)
        .where({ is_admin: true })
        .orderBy('name')
        .first('id'),
    );
    if (role === undefined) {
      throw new Error('No admin role exists. Run pnpm run db:bootstrap.');
    }
    await knex(SYSTEM_TABLES.userRoles)
      .insert({ user_id: user.id, role_id: role.id })
      .onConflict()
      .ignore();
    console.log(`Admin role granted to ${email}`);
  } finally {
    await knex.destroy();
  }
}
