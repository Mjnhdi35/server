/**
 * Writes the rows of one kind of table. Most tables use `RecordWriter`; a table whose rows mean
 * more than data, such as a registry table, has its own writer.
 */
export interface TableWriter {
  /** Returns the id of the new row. */
  create(tableName: string, body: unknown, userId: string): Promise<string>;
  update(tableName: string, id: string, body: unknown): Promise<void>;
  remove(tableName: string, id: string): Promise<void>;
}
