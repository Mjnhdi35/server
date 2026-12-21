import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { z } from '@monorepo/validation';
import { KNEX } from '../database/knex.js';
import { uuidToBinary } from '../database/schema-columns.js';
import { uuidText } from '../registry/column-type.js';
import { SYSTEM_TABLES } from '../registry/system-tables.js';
import { type Access, grantOf, TABLE_ACTIONS } from './table-action.js';

const uuidColumn = z.instanceof(Buffer).transform(uuidText);

const grantRowsSchema = z.array(
  z.object({ table_name: z.string(), action: z.enum(TABLE_ACTIONS) }),
);

const adminHoldersSchema = z.array(
  z.object({
    user_role_id: z.string(),
    user_id: uuidColumn,
    role_id: uuidColumn,
  }),
);

export type AdminHolding = {
  readonly userRoleId: string;
  readonly userId: string;
  readonly roleId: string;
};

@Injectable()
export class AccessRepository {
  constructor(@Inject(KNEX) private readonly knex: Knex) {}

  async findAccess(userId: string): Promise<Access> {
    const user = uuidToBinary(userId);
    const adminQuery: Promise<unknown> = this.knex(
      `${SYSTEM_TABLES.userRoles} as ur`,
    )
      .join(`${SYSTEM_TABLES.roles} as r`, 'r.id', 'ur.role_id')
      .where({ 'ur.user_id': user, 'r.is_admin': true })
      .first('ur.id');
    const grantsQuery: Promise<unknown> = this.knex(
      `${SYSTEM_TABLES.tablePermissions} as p`,
    )
      .join(`${SYSTEM_TABLES.userRoles} as ur`, 'ur.role_id', 'p.role_id')
      .join(`${SYSTEM_TABLES.table} as t`, 't.id', 'p.table_id')
      .where('ur.user_id', user)
      .distinct('t.name as table_name', 'p.action');
    const [admin, grants] = await Promise.all([adminQuery, grantsQuery]);
    return {
      isAdmin: admin !== undefined,
      grants: grantRowsSchema
        .parse(grants)
        .map((row) => grantOf(row.table_name, row.action)),
    };
  }

  async findUserIdsByRole(roleId: string): Promise<string[]> {
    return z.array(uuidColumn).parse(
      await this.knex(SYSTEM_TABLES.userRoles)
        .where({ role_id: uuidToBinary(roleId) })
        .pluck('user_id'),
    );
  }

  /** Every role assignment that makes a user an admin. */
  async findAdminHoldings(): Promise<AdminHolding[]> {
    const rows = adminHoldersSchema.parse(
      await this.knex(`${SYSTEM_TABLES.userRoles} as ur`)
        .join(`${SYSTEM_TABLES.roles} as r`, 'r.id', 'ur.role_id')
        // A deleted user keeps their roles but can no longer act as an admin.
        .join(`${SYSTEM_TABLES.users} as u`, 'u.id', 'ur.user_id')
        .whereNull('u.deleted_at')
        .where('r.is_admin', true)
        .select('ur.id as user_role_id', 'ur.user_id', 'ur.role_id'),
    );
    return rows.map((row) => ({
      userRoleId: row.user_role_id,
      userId: row.user_id,
      roleId: row.role_id,
    }));
  }
}
