import { Injectable } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { z } from '@monorepo/validation';
import { TableAccess } from '../../access/table-access.js';
import { SchemaStore } from '../../registry/schema-store.js';
import { SYSTEM_TABLES } from '../../registry/system-tables.js';
import { passwordSchema } from '../../auth/credentials.schema.js';
import { emailSchema } from '../../users/email.schema.js';
import { parseBody, parseId, translateErrors } from '../record-input.js';
import { RecordsRepository } from '../records.repository.js';
import { SystemRows } from './system-rows.js';
import type { TableWriter } from './table-writer.js';

const createUserSchema = z.strictObject({
  email: emailSchema,
  password: passwordSchema.optional(),
});

const updateUserSchema = createUserSchema.partial();

/** Writes `users`: the password arrives as `password` and is stored only as its hash. */
@Injectable()
export class UserWriter implements TableWriter {
  private readonly rows: SystemRows;

  constructor(
    schema: SchemaStore,
    private readonly records: RecordsRepository,
    private readonly hasher: PasswordHasher,
    private readonly access: TableAccess,
  ) {
    this.rows = new SystemRows(schema, records, SYSTEM_TABLES.users);
  }

  async create(_: string, body: unknown): Promise<string> {
    const input = parseBody(createUserSchema, body);
    return translateErrors(
      this.records.insert(await this.rows.table(), await this.values(input)),
    );
  }

  async update(_: string, id: string, body: unknown): Promise<void> {
    const input = parseBody(updateUserSchema, body);
    const table = await this.rows.table();
    await translateErrors(
      this.records.update(table, parseId(table, id), await this.values(input)),
    );
  }

  async remove(_: string, id: string): Promise<void> {
    await this.rows.find(id);
    await this.access.assertAdminRemains((holding) => holding.userId === id);
    await this.rows.delete(id);
    await this.access.forgetUsers([id]);
  }

  private async values(input: {
    email?: string;
    password?: string;
  }): Promise<Record<string, string>> {
    const values: Record<string, string> = {};
    if (input.email !== undefined) {
      values.email = input.email;
    }
    if (input.password !== undefined) {
      values.password_hash = await this.hasher.hash(input.password);
    }
    return values;
  }
}
