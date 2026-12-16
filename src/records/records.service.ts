import { Injectable } from '@nestjs/common';
import { requireTable, SchemaStore } from '../registry/schema-store.js';
import { SYSTEM_TABLES } from '../registry/system-tables.js';
import type { StoredTable } from '../registry/table-definition.js';
import type { RecordRow } from './record-codec.js';
import { parseId, recordNotFound } from './record-input.js';
import { parseListQuery, parseSelection } from './records-query.js';
import { RecordsRepository } from './records.repository.js';
import { ColumnRegistryWriter } from './writers/column-registry.writer.js';
import { RecordWriter } from './writers/record.writer.js';
import { RelationRegistryWriter } from './writers/relation-registry.writer.js';
import { RoleWriter } from './writers/role.writer.js';
import { TablePermissionWriter } from './writers/table-permission.writer.js';
import { TableRegistryWriter } from './writers/table-registry.writer.js';
import { UserRoleWriter } from './writers/user-role.writer.js';
import { UserWriter } from './writers/user.writer.js';
import type { TableWriter } from './writers/table-writer.js';

export type RecordPage = {
  readonly items: RecordRow[];
  readonly nextCursor: string | null;
};

/**
 * Serves the rows of every registered table. Reading is the same for all of them; writing goes
 * to the writer of the table, so a registry row changes the registry and a record changes data.
 */
@Injectable()
export class RecordsService {
  private readonly writers: ReadonlyMap<string, TableWriter>;

  constructor(
    private readonly schema: SchemaStore,
    private readonly records: RecordsRepository,
    private readonly recordWriter: RecordWriter,
    tableRegistryWriter: TableRegistryWriter,
    columnRegistryWriter: ColumnRegistryWriter,
    relationRegistryWriter: RelationRegistryWriter,
    userWriter: UserWriter,
    roleWriter: RoleWriter,
    userRoleWriter: UserRoleWriter,
    tablePermissionWriter: TablePermissionWriter,
  ) {
    this.writers = new Map<string, TableWriter>([
      [SYSTEM_TABLES.table, tableRegistryWriter],
      [SYSTEM_TABLES.column, columnRegistryWriter],
      [SYSTEM_TABLES.relation, relationRegistryWriter],
      [SYSTEM_TABLES.users, userWriter],
      [SYSTEM_TABLES.roles, roleWriter],
      [SYSTEM_TABLES.userRoles, userRoleWriter],
      [SYSTEM_TABLES.tablePermissions, tablePermissionWriter],
    ]);
  }

  async list(tableName: string, query: unknown): Promise<RecordPage> {
    const table = await this.readableTable(tableName);
    return this.records.list(
      table,
      parseListQuery(query, table, await this.schema.get()),
    );
  }

  async get(
    tableName: string,
    id: string,
    query: unknown = {},
  ): Promise<RecordRow> {
    const table = await this.readableTable(tableName);
    const selection = parseSelection(query, table, await this.schema.get());
    const record = await this.records.findById(
      table,
      parseId(table, id),
      selection,
    );
    if (record === null) {
      throw recordNotFound(id);
    }
    return record;
  }

  async create(tableName: string, body: unknown): Promise<RecordRow> {
    const id = await this.writerFor(tableName).create(tableName, body);
    return this.get(tableName, id);
  }

  async update(
    tableName: string,
    id: string,
    body: unknown,
  ): Promise<RecordRow> {
    await this.writerFor(tableName).update(tableName, id, body);
    return this.get(tableName, id);
  }

  remove(tableName: string, id: string): Promise<void> {
    return this.writerFor(tableName).remove(tableName, id);
  }

  private writerFor(tableName: string): TableWriter {
    return this.writers.get(tableName) ?? this.recordWriter;
  }

  /** Every registered table is readable; TablePolicy decides who may read it. */
  private async readableTable(name: string): Promise<StoredTable> {
    return requireTable(await this.schema.get(), name);
  }
}
