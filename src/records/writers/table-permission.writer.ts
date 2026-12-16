import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { TABLE_ACTIONS } from '../../access/table-action.js';
import { TableAccess } from '../../access/table-access.js';
import { BusinessError } from '../../common/errors/business-error.js';
import { IDENTIFIER_MAX_LENGTH } from '../../database/column-limits.js';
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

const TABLE = SYSTEM_TABLES.tablePermissions;

const createTablePermissionSchema = z.strictObject({
  role_id: z.uuid(),
  table_name: z.string().min(1).max(IDENTIFIER_MAX_LENGTH),
  action: z.enum(TABLE_ACTIONS),
});

/** Lets a role do one action on one registered table. A permission is never changed in place. */
@Injectable()
export class TablePermissionWriter implements TableWriter {
  private readonly rows: SystemRows;

  constructor(
    private readonly schema: SchemaStore,
    private readonly records: RecordsRepository,
    private readonly access: TableAccess,
  ) {
    this.rows = new SystemRows(schema, records, TABLE);
  }

  async create(_: string, body: unknown): Promise<string> {
    const input = parseBody(createTablePermissionSchema, body);
    if (!(await this.schema.get()).has(input.table_name)) {
      throw new BusinessError(
        'INVALID_RECORD',
        `table_name: ${input.table_name} is not a registered table`,
      );
    }
    const id = await translateErrors(
      this.records.insert(await this.rows.table(), input),
    );
    await this.access.forgetRoleHolders(input.role_id);
    return id;
  }

  update(): Promise<void> {
    return Promise.reject(rowNotUpdatable(TABLE));
  }

  async remove(_: string, id: string): Promise<void> {
    const roleId = await this.rows.findText(id, 'role_id');
    await this.rows.delete(id);
    await this.access.forgetRoleHolders(roleId);
  }
}
