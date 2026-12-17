import { Injectable } from '@nestjs/common';
import {
  assertUserTable,
  requireTable,
  SchemaStore,
} from '../../registry/schema-store.js';
import type { StoredTable } from '../../registry/table-definition.js';
import {
  parseId,
  recordNotFound,
  recordValues,
  translateErrors,
} from '../record-input.js';
import { RecordsRepository } from '../records.repository.js';
import type { TableWriter } from './table-writer.js';

/** Writes the records of a user table. */
@Injectable()
export class RecordWriter implements TableWriter {
  constructor(
    private readonly schema: SchemaStore,
    private readonly records: RecordsRepository,
  ) {}

  async create(tableName: string, body: unknown): Promise<string> {
    const table = await this.writableTable(tableName);
    return translateErrors(
      this.records.insert(table, recordValues(table, 'create', body)),
    );
  }

  async update(tableName: string, id: string, body: unknown): Promise<void> {
    const table = await this.writableTable(tableName);
    const values = recordValues(table, 'update', body);
    await translateErrors(
      this.records.update(table, parseId(table, id), values),
    );
  }

  async remove(tableName: string, id: string): Promise<void> {
    const table = await this.writableTable(tableName);
    const deleted = await translateErrors(
      this.records.delete(table, parseId(table, id)),
    );
    if (!deleted) {
      throw recordNotFound(id);
    }
  }

  private async writableTable(name: string): Promise<StoredTable> {
    const table = requireTable(await this.schema.get(), name);
    assertUserTable(table);
    return table;
  }
}
