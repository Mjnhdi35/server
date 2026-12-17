import { requireTable } from '../../registry/schema-store.js';
import type { SchemaStore } from '../../registry/schema-store.js';
import type { StoredTable } from '../../registry/table-definition.js';
import type { RecordRow } from '../record-codec.js';
import { parseId, recordNotFound } from '../record-input.js';
import type { RecordsRepository } from '../records.repository.js';

/** Reading and deleting one row of a system table that has a writer of its own. */
export class SystemRows {
  constructor(
    private readonly schema: SchemaStore,
    private readonly records: RecordsRepository,
    private readonly tableName: string,
  ) {}

  async table(): Promise<StoredTable> {
    return requireTable(await this.schema.get(), this.tableName);
  }

  /** The row as the API returns it, or RECORD_NOT_FOUND. */
  async find(id: string): Promise<RecordRow> {
    const table = await this.table();
    const row = await this.records.findById(table, parseId(table, id), {
      fields: table.columns,
      relations: [],
    });
    if (row === null) {
      throw recordNotFound(id);
    }
    return row;
  }

  /** One text column of the row, such as the id of a referenced row. */
  async findText(id: string, column: string): Promise<string> {
    const value = (await this.find(id))[column];
    if (typeof value !== 'string') {
      throw new Error(`${this.tableName}.${column} is not text`);
    }
    return value;
  }

  async delete(id: string): Promise<void> {
    const table = await this.table();
    if (!(await this.records.delete(table, parseId(table, id)))) {
      throw recordNotFound(id);
    }
  }
}
