import { Injectable } from '@nestjs/common';
import { z } from '@monorepo/validation';
import { TableAccess } from '../../access/table-access.js';
import { SchemaStore } from '../../registry/schema-store.js';
import { SYSTEM_TABLES } from '../../registry/system-tables.js';
import {
  parseBody,
  rowNotUpdatable,
  translateErrors,
} from '../record-input.js';
import { RecordsRepository } from '../records.repository.js';
import { SystemRows } from './system-rows.js';
import type { TableWriter } from './table-writer.js';

const TABLE = SYSTEM_TABLES.userRoles;

const createUserRoleSchema = z.strictObject({
  user_id: z.uuid(),
  role_id: z.uuid(),
});

/** Gives a role to a user, or takes it away. An assignment is never changed in place. */
@Injectable()
export class UserRoleWriter implements TableWriter {
  private readonly rows: SystemRows;

  constructor(
    schema: SchemaStore,
    private readonly records: RecordsRepository,
    private readonly access: TableAccess,
  ) {
    this.rows = new SystemRows(schema, records, TABLE);
  }

  async create(_: string, body: unknown): Promise<string> {
    const input = parseBody(createUserRoleSchema, body);
    const id = await translateErrors(
      this.records.insert(await this.rows.table(), input),
    );
    await this.access.forgetUsers([input.user_id]);
    return id;
  }

  update(): Promise<void> {
    return Promise.reject(rowNotUpdatable(TABLE));
  }

  async remove(_: string, id: string): Promise<void> {
    const userId = await this.rows.findText(id, 'user_id');
    await this.access.assertAdminRemains(
      (holding) => holding.userRoleId === id,
    );
    await this.rows.delete(id);
    await this.access.forgetUsers([userId]);
  }
}
