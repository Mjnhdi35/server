import type { Knex } from 'knex';
import * as createUsers from './20261215000100-create-users.js';
import * as createRolesAndPermissions from './20261215000200-create-roles-and-permissions.js';
import * as seedDefaultRoles from './20261215000300-seed-default-roles.js';
import * as createRegistryTables from './20261216000100-create-registry-tables.js';
import * as addColumnFlags from './20261216000200-add-column-flags.js';
import * as authTablesForRegistry from './20261216000300-auth-tables-for-registry.js';
import * as createRelationRegistry from './20261216000400-create-relation-registry.js';
import * as normalizeRegistry from './20261217000100-normalize-registry.js';
import * as columnLimitsAndSoftDelete from './20261217000200-column-limits-and-soft-delete.js';
import * as changesetStatus from './20261223000100-changeset-status.js';
import * as tableRegistryColumns from './20261223000200-table-registry-columns.js';

type Migration = Pick<Knex.Migration, 'up' | 'down'>;

/** Every migration in the order it runs. A new migration is added at the end, never in between. */
export const MIGRATIONS: ReadonlyMap<string, Migration> = new Map([
  ['20261215000100-create-users', createUsers],
  ['20261215000200-create-roles-and-permissions', createRolesAndPermissions],
  ['20261215000300-seed-default-roles', seedDefaultRoles],
  ['20261216000100-create-registry-tables', createRegistryTables],
  ['20261216000200-add-column-flags', addColumnFlags],
  ['20261216000300-auth-tables-for-registry', authTablesForRegistry],
  ['20261216000400-create-relation-registry', createRelationRegistry],
  ['20261217000100-normalize-registry', normalizeRegistry],
  ['20261217000200-column-limits-and-soft-delete', columnLimitsAndSoftDelete],
  ['20261223000100-changeset-status', changesetStatus],
  ['20261223000200-table-registry-columns', tableRegistryColumns],
]);

/**
 * Hands Knex the migrations imported above instead of letting it scan a folder, so the same list
 * runs under tsx from src/ and under node from dist/.
 */
export const migrationSource: Knex.MigrationSource<string> = {
  getMigrations: () => Promise.resolve([...MIGRATIONS.keys()]),
  getMigrationName: (name) => name,
  getMigration: (name) => {
    const migration = MIGRATIONS.get(name);
    if (migration === undefined) {
      return Promise.reject(new Error(`Unknown migration: ${name}`));
    }
    return Promise.resolve(migration);
  },
};
