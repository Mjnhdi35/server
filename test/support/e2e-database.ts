import type { INestApplication } from '@nestjs/common';
import type { Knex } from 'knex';
import { KNEX } from '../../src/database/knex.js';

const SEEDED_ROLES = ['admin', 'member'];

export function knexOf(app: INestApplication): Knex {
  return app.get<Knex>(KNEX);
}

/** Removes every user, with their role assignments, and every role the seed did not create. */
export async function clearUsers(knex: Knex): Promise<void> {
  await knex('users').delete();
  await knex('roles').whereNotIn('name', SEEDED_ROLES).delete();
}

export async function grantRole(
  knex: Knex,
  email: string,
  roleName: string,
): Promise<void> {
  const user = await knex('users').where({ email }).first('id');
  const role = await knex('roles').where({ name: roleName }).first('id');
  if (user === undefined || role === undefined) {
    throw new Error(`No user ${email} or no role ${roleName}`);
  }
  await knex('user_roles').insert({ user_id: user.id, role_id: role.id });
}
