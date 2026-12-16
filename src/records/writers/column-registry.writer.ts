import { Injectable } from '@nestjs/common';
import { SchemaStore } from '../../registry/schema-store.js';
import { ColumnsService } from '../../schema/columns.service.js';
import {
  createColumnInputSchema,
  updateColumnInputSchema,
} from '../../schema/schema.input.js';
import { findTableById } from '../../schema/tables.service.js';
import { parseBody } from '../record-input.js';
import type { TableWriter } from './table-writer.js';

/** A row of column_registry registers, renames or unregisters a column. */
@Injectable()
export class ColumnRegistryWriter implements TableWriter {
  constructor(
    private readonly schema: SchemaStore,
    private readonly columns: ColumnsService,
  ) {}

  async create(_tableName: string, body: unknown): Promise<string> {
    const { tableId, column } = parseBody(createColumnInputSchema, body);
    const { name } = findTableById(await this.schema.get(), tableId);
    const table = await this.columns.add(name, column);
    const added = table.columns.find(
      (candidate) => candidate.name === column.name,
    );
    if (added === undefined) {
      throw new Error(`Column is not registered: ${name}.${column.name}`);
    }
    return added.id;
  }

  async update(_tableName: string, id: string, body: unknown): Promise<void> {
    const { name } = parseBody(updateColumnInputSchema, body);
    await this.columns.rename(id, name);
  }

  remove(_tableName: string, id: string): Promise<void> {
    return this.columns.remove(id);
  }
}
