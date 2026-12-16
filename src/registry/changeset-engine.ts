import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { z } from 'zod';
import { BusinessError } from '../common/errors/business-error.js';
import { KNEX } from '../database/knex.js';
import type { ChangesetOperation } from './changeset-operation.js';
import { REGISTRY_CHANGESET_LOCK, RegistryLock } from './registry-lock.js';
import { columnInsertRow, relationInsertRow } from './registry-row.js';
import { SchemaStore } from './schema-store.js';
import type { PlannedColumn, SchemaOverview } from './table-definition.js';
import { SYSTEM_TABLES } from './system-tables.js';

export type DefineOperation = (
  schema: SchemaOverview,
) => ChangesetOperation | Promise<ChangesetOperation>;

@Injectable()
export class ChangesetEngine {
  constructor(
    @Inject(KNEX) private readonly knex: Knex,
    private readonly lock: RegistryLock,
    private readonly store: SchemaStore,
  ) {}

  /**
   * Runs one registry change. `define` gets the registry as it is inside the lock: a change defined
   * before the lock could miss one that another request has just applied.
   */
  async change(define: DefineOperation): Promise<void> {
    const outcome = await this.lock.runExclusive(
      REGISTRY_CHANGESET_LOCK.key,
      REGISTRY_CHANGESET_LOCK.ttlMs,
      async () => {
        const operation = await define(await this.store.load());
        await this.apply(`${operation.kind}:${randomUUID()}`, [operation]);
      },
    );
    if (outcome.status === 'busy') {
      throw new BusinessError(
        'SCHEMA_CHANGE_IN_PROGRESS',
        'Another schema change is running; retry later',
      );
    }
    await this.store.invalidate();
  }

  /** Writes the registry rows and the changeset_log row in one transaction. */
  async apply(
    name: string,
    operations: readonly ChangesetOperation[],
  ): Promise<void> {
    await this.knex.transaction(async (transaction) => {
      for (const operation of operations) {
        await writeRegistry(transaction, operation);
      }
      await transaction(SYSTEM_TABLES.changesetLog).insert({
        name,
        operations: JSON.stringify(operations),
      });
    });
  }
}

async function writeRegistry(
  knex: Knex,
  operation: ChangesetOperation,
): Promise<void> {
  const tables = () => knex(SYSTEM_TABLES.table);
  const columns = () => knex(SYSTEM_TABLES.column);
  const relations = () => knex(SYSTEM_TABLES.relation);

  switch (operation.kind) {
    case 'createRelation':
      await relations().insert(relationInsertRow(operation.relation));
      return;
    case 'setRelationAlias':
      await relations()
        .where({
          many_table: operation.manyTable,
          many_column: operation.manyColumn,
        })
        .update({ one_alias: operation.oneAlias });
      return;
    case 'dropRelation':
      await relations()
        .where({
          many_table: operation.manyTable,
          many_column: operation.manyColumn,
        })
        .delete();
      return;
  }

  if (operation.kind === 'createTable') {
    const { name, description, isSystem } = operation.table;
    await tables().insert({
      name,
      description,
      is_system: isSystem,
      version: 1,
    });
    const tableId = await tableIdOf(knex, name);
    await columns().insert(
      operation.table.columns.map((column: PlannedColumn) =>
        columnInsertRow(tableId, column),
      ),
    );
    return;
  }

  const tableId = await tableIdOf(knex, operation.tableName);
  if (operation.kind === 'dropTable') {
    await relations().where({ many_table: operation.tableName }).delete();
    await tables().where({ id: tableId }).delete();
    return;
  }
  await tables().where({ id: tableId }).increment('version');
  switch (operation.kind) {
    case 'renameTable':
      await tables().where({ id: tableId }).update({ name: operation.newName });
      await relations()
        .where({ many_table: operation.tableName })
        .update({ many_table: operation.newName });
      await relations()
        .where({ one_table: operation.tableName })
        .update({ one_table: operation.newName });
      return;
    case 'addColumn':
      await columns().insert(columnInsertRow(tableId, operation.column));
      return;
    case 'renameColumn':
      await columns()
        .where({ table_id: tableId, name: operation.columnName })
        .update({ name: operation.newName });
      await relations()
        .where({
          many_table: operation.tableName,
          many_column: operation.columnName,
        })
        .update({ many_column: operation.newName });
      return;
    case 'dropColumn':
      await columns()
        .where({ table_id: tableId, name: operation.columnName })
        .delete();
      return;
  }
}

async function tableIdOf(knex: Knex, name: string): Promise<string> {
  const row: unknown = await knex(SYSTEM_TABLES.table)
    .where({ name })
    .first('id');
  return z.object({ id: z.coerce.string() }).parse(row).id;
}
