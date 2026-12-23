import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Knex } from 'knex';
import { z } from '@monorepo/validation';
import { BusinessError } from '../common/errors/business-error.js';
import { KNEX } from '../database/knex.js';
import { uuidToBinary } from '../database/schema-columns.js';
import type { ChangesetOperation } from './changeset-operation.js';
import { REGISTRY_CHANGESET_LOCK, RegistryLock } from './registry-lock.js';
import { aliasInsertRow, columnInsertRow } from './registry-row.js';
import { SchemaStore } from './schema-store.js';
import type { PlannedColumn, SchemaOverview } from './table-definition.js';
import { SYSTEM_TABLES } from './system-tables.js';

export type DefineOperation = (
  schema: SchemaOverview,
) => ChangesetOperation | Promise<ChangesetOperation>;

/**
 * A change of the physical schema. MySQL commits DDL at once, so a transaction cannot undo it:
 * `reverse` does, and gets the error so it can tell what `run` left behind.
 */
export type SchemaChange = {
  readonly intent: {
    readonly kind: ChangesetOperation['kind'];
    readonly tableName: string;
  };
  readonly run: () => Promise<void>;
  readonly reverse: (error: unknown) => Promise<void>;
  /** The registry change, built from what the database reports after `run`. */
  readonly describe: () => Promise<ChangesetOperation>;
};

@Injectable()
export class ChangesetEngine {
  private readonly logger = new Logger(ChangesetEngine.name);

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
    await this.exclusively(async () => {
      const operation = await define(await this.store.load());
      await this.apply(`${operation.kind}:${randomUUID()}`, [operation]);
    });
  }

  /**
   * Changes the physical schema and the registry (ADR-0012): logs the changeset as pending, runs
   * the DDL, then writes the registry rows. A failure reverses the DDL and marks it failed; a
   * changeset that stays pending shows that the process or the reversal stopped in between.
   */
  async changeSchema(
    plan: (schema: SchemaOverview) => Promise<SchemaChange>,
  ): Promise<void> {
    await this.exclusively(async () => {
      const change = await plan(await this.store.load());
      const name = `${change.intent.kind}:${randomUUID()}`;
      await this.knex(SYSTEM_TABLES.changesetLog).insert({
        name,
        operations: JSON.stringify([change.intent]),
        status: 'pending',
      });
      try {
        await change.run();
        const operation = await change.describe();
        await this.knex.transaction(async (transaction) => {
          await writeRegistry(transaction, operation);
          await transaction(SYSTEM_TABLES.changesetLog)
            .where({ name })
            .update({
              operations: JSON.stringify([operation]),
              status: 'applied',
            });
        });
      } catch (error) {
        await this.reverse(change, name, error);
        throw error;
      }
    });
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

  private async exclusively(work: () => Promise<void>): Promise<void> {
    const outcome = await this.lock.runExclusive(
      REGISTRY_CHANGESET_LOCK.key,
      REGISTRY_CHANGESET_LOCK.ttlMs,
      work,
    );
    if (outcome.status === 'busy') {
      throw new BusinessError(
        'SCHEMA_CHANGE_IN_PROGRESS',
        'Another schema change is running; retry later',
      );
    }
    await this.store.invalidate();
  }

  /** Never throws, so the caller reports why the change failed, not why the reversal did. */
  private async reverse(
    change: SchemaChange,
    name: string,
    cause: unknown,
  ): Promise<void> {
    try {
      await change.reverse(cause);
      await this.knex(SYSTEM_TABLES.changesetLog)
        .where({ name })
        .update({ status: 'failed' });
    } catch (error) {
      this.logger.error(
        `Changeset ${name} is left pending: it could not be reversed`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}

async function writeRegistry(
  knex: Knex,
  operation: ChangesetOperation,
): Promise<void> {
  const tables = () => knex(SYSTEM_TABLES.table);
  const fields = () => knex(SYSTEM_TABLES.column);

  switch (operation.kind) {
    case 'createRelation': {
      const { relation } = operation;
      const column = await columnIdOf(
        knex,
        await tableIdOf(knex, relation.manyTable),
        relation.manyColumn,
      );
      await fields()
        .where({ id: column })
        .update({
          references_table_id: await tableIdOf(knex, relation.oneTable),
          on_delete: relation.onDelete,
        });
      if (relation.oneAlias !== null) {
        await insertAlias(knex, relation.oneTable, relation.oneAlias, column);
      }
      return;
    }
    case 'setRelationAlias': {
      const column = await columnIdOf(
        knex,
        await tableIdOf(knex, operation.manyTable),
        operation.manyColumn,
      );
      const alias = fields().where({ inverse_of_column_id: column });
      if (operation.oneAlias === null) {
        await alias.delete();
        return;
      }
      if ((await alias.clone().update({ name: operation.oneAlias })) === 0) {
        await insertAlias(
          knex,
          await oneTableOf(knex, column),
          operation.oneAlias,
          column,
        );
      }
      return;
    }
    case 'dropRelation': {
      const column = await columnIdOf(
        knex,
        await tableIdOf(knex, operation.manyTable),
        operation.manyColumn,
      );
      await fields().where({ inverse_of_column_id: column }).delete();
      await fields()
        .where({ id: column })
        .update({ references_table_id: null, on_delete: null });
      return;
    }
  }

  if (operation.kind === 'createTable') {
    const { name, description, isSystem, displayName, softDeleteColumn } =
      operation.table;
    const { settings } = operation;
    await tables().insert({
      name,
      description,
      is_system: isSystem,
      display_name: displayName,
      version: 1,
      ...(settings && {
        is_singleton: settings.isSingleton,
        is_hidden: settings.isHidden,
        sort: settings.sort,
        created_by:
          settings.createdBy === null ? null : uuidToBinary(settings.createdBy),
      }),
    });
    const tableId = await tableIdOf(knex, name);
    for (const column of operation.table.columns) {
      await insertColumn(knex, tableId, column);
    }
    await setSoftDeleteColumn(knex, tableId, softDeleteColumn);
    return;
  }

  const tableId = await tableIdOf(knex, operation.tableName);
  if (operation.kind === 'dropTable') {
    await unregisterTable(knex, tableId);
    return;
  }
  await tables().where({ id: tableId }).increment('version');
  switch (operation.kind) {
    case 'renameTable':
      await tables().where({ id: tableId }).update({ name: operation.newName });
      return;
    case 'setSoftDeleteColumn':
      await setSoftDeleteColumn(knex, tableId, operation.columnName);
      return;
    case 'addColumn':
      await insertColumn(knex, tableId, {
        ...operation.column,
        position: await nextPosition(knex, tableId),
      });
      return;
    case 'renameColumn':
      await fields()
        .where({ table_id: tableId, name: operation.columnName })
        .update({ name: operation.newName });
      return;
    case 'dropColumn':
      await fields()
        .where({ table_id: tableId, name: operation.columnName })
        .delete();
      return;
  }
}

async function insertColumn(
  knex: Knex,
  tableId: string,
  column: PlannedColumn,
): Promise<void> {
  await knex(SYSTEM_TABLES.column).insert(columnInsertRow(tableId, column));
}

async function setSoftDeleteColumn(
  knex: Knex,
  tableId: string,
  columnName: string | null,
): Promise<void> {
  await knex(SYSTEM_TABLES.table)
    .where({ id: tableId })
    .update({
      soft_delete_column_id:
        columnName === null
          ? null
          : await columnIdOf(knex, tableId, columnName),
    });
}

/** The place after the last field of a table, its aliases included. */
async function nextPosition(knex: Knex, tableId: string): Promise<number> {
  const row: unknown = await knex(SYSTEM_TABLES.column)
    .where({ table_id: tableId })
    .max('position as position')
    .first();
  const { position } = z
    .object({ position: z.number().int().nullable() })
    .parse(row);
  return (position ?? -1) + 1;
}

/** An alias takes the place after the last field of its table. */
async function insertAlias(
  knex: Knex,
  tableName: string,
  name: string,
  inverseOfColumnId: string,
): Promise<void> {
  const tableId = await tableIdOf(knex, tableName);
  await knex(SYSTEM_TABLES.column).insert(
    aliasInsertRow(
      tableId,
      name,
      inverseOfColumnId,
      await nextPosition(knex, tableId),
    ),
  );
}

/**
 * Removes a table's registry rows. The foreign keys between registry rows are RESTRICT, so the
 * aliases that read this table's relations, its own relations and its soft-delete column go first.
 */
async function unregisterTable(knex: Knex, tableId: string): Promise<void> {
  const fields = () => knex(SYSTEM_TABLES.column);
  // MySQL cannot delete from a table that the subquery reads, so the ids are read first.
  const columnIds = await fields().where({ table_id: tableId }).pluck('id');
  await fields().whereIn('inverse_of_column_id', columnIds).delete();
  await fields()
    .where({ table_id: tableId })
    .update({ references_table_id: null, on_delete: null });
  await knex(SYSTEM_TABLES.table)
    .where({ id: tableId })
    .update({ soft_delete_column_id: null });
  await knex(SYSTEM_TABLES.table).where({ id: tableId }).delete();
}

async function tableIdOf(knex: Knex, name: string): Promise<string> {
  const row: unknown = await knex(SYSTEM_TABLES.table)
    .where({ name })
    .first('id');
  return z.object({ id: z.coerce.string() }).parse(row).id;
}

async function columnIdOf(
  knex: Knex,
  tableId: string,
  columnName: string,
): Promise<string> {
  const row: unknown = await knex(SYSTEM_TABLES.column)
    .where({ table_id: tableId, name: columnName, kind: 'column' })
    .first('id');
  return z.object({ id: z.coerce.string() }).parse(row).id;
}

async function oneTableOf(knex: Knex, columnId: string): Promise<string> {
  const row: unknown = await knex(`${SYSTEM_TABLES.column} as c`)
    .join(`${SYSTEM_TABLES.table} as t`, 't.id', 'c.references_table_id')
    .where('c.id', columnId)
    .first('t.name');
  return z.object({ name: z.string() }).parse(row).name;
}
