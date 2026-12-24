import { Injectable } from '@nestjs/common';
import {
  createTableInputSchema,
  updateTableInputSchema,
} from '../../schema/schema.input.js';
import { TablesService } from '../../schema/tables.service.js';
import { parseBody } from '../record-input.js';
import type { TableWriter } from './table-writer.js';

/** A row of table_registry registers, renames or unregisters a table. */
@Injectable()
export class TableRegistryWriter implements TableWriter {
  constructor(private readonly tables: TablesService) {}

  async create(
    _tableName: string,
    body: unknown,
    userId: string,
  ): Promise<string> {
    const table = await this.tables.create(
      parseBody(createTableInputSchema, body),
      userId,
    );
    return table.id;
  }

  update(_tableName: string, id: string, body: unknown): Promise<void> {
    return this.tables.update(id, parseBody(updateTableInputSchema, body));
  }

  remove(_tableName: string, id: string): Promise<void> {
    return this.tables.remove(id);
  }
}
