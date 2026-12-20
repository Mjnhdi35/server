import { Injectable } from '@nestjs/common';
import { z } from '@monorepo/validation';
import { TableAccess } from '../../access/table-access.js';
import { SchemaStore } from '../../registry/schema-store.js';
import { SYSTEM_TABLES } from '../../registry/system-tables.js';
import { parseBody, parseId, translateErrors } from '../record-input.js';
import { RecordsRepository } from '../records.repository.js';
import { SystemRows } from './system-rows.js';
import type { TableWriter } from './table-writer.js';

const createRoleSchema = z.strictObject({
  name: z.string().regex(/^[a-z][a-z0-9-]{1,63}$/, {
    message: 'Role names are 2 to 64 lowercase letters, digits or hyphens',
  }),
  is_admin: z.boolean().optional(),
});

const updateRoleSchema = createRoleSchema.partial();

@Injectable()
export class RoleWriter implements TableWriter {
  private readonly rows: SystemRows;

  constructor(
    schema: SchemaStore,
    private readonly records: RecordsRepository,
    private readonly access: TableAccess,
  ) {
    this.rows = new SystemRows(schema, records, SYSTEM_TABLES.roles);
  }

  async create(_: string, body: unknown): Promise<string> {
    const input = parseBody(createRoleSchema, body);
    return translateErrors(this.records.insert(await this.rows.table(), input));
  }

  async update(_: string, id: string, body: unknown): Promise<void> {
    const input = parseBody(updateRoleSchema, body);
    const table = await this.rows.table();
    await this.rows.find(id);
    if (input.is_admin === false) {
      await this.access.assertAdminRemains((holding) => holding.roleId === id);
    }
    await translateErrors(
      this.records.update(table, parseId(table, id), input),
    );
    await this.access.forgetRoleHolders(id);
  }

  async remove(_: string, id: string): Promise<void> {
    await this.rows.find(id);
    await this.access.assertAdminRemains((holding) => holding.roleId === id);
    await this.access.forgetRoleHolders(id);
    await this.rows.delete(id);
  }
}
