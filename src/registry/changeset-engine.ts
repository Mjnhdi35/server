import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { z } from 'zod';
import { BusinessError } from '../common/errors/business-error.js';
import { KNEX } from '../database/knex.js';
import {
  decodeOperations,
  encodeOperations,
} from './changeset-operation-codec.js';
import type { ChangesetOperation } from './changeset-operation.js';
import { REGISTRY_CHANGESET_LOCK, RegistryLock } from './registry-lock.js';
import { columnInsertRow } from './registry-row.js';
import { SchemaStore } from './schema-store.js';
import { ddlStatementsFor } from './table-ddl.js';
import type { PlannedColumn, SchemaOverview } from './table-definition.js';

export type RecoveredChangeset =
  | { readonly name: string; readonly status: 'applied' }
  | {
      readonly name: string;
      readonly status: 'failed';
      readonly message: string;
    };

export type DefineOperation = (
  schema: SchemaOverview,
) => ChangesetOperation | Promise<ChangesetOperation>;

const pendingRowsSchema = z.array(
  z.object({
    name: z.string(),
    operations: z.string(),
    ddl_done: z.number().int().nonnegative(),
  }),
);

@Injectable()
export class ChangesetEngine {
  constructor(
    @Inject(KNEX) private readonly knex: Knex,
    private readonly lock: RegistryLock,
    private readonly store: SchemaStore,
  ) {}

  /**
   * Runs one schema change. `define` gets the registry as it is inside the lock: a change defined
   * before the lock could miss one that another request has just applied.
   */
  async change(define: DefineOperation): Promise<void> {
    const outcome = await this.lock.runExclusive(
      REGISTRY_CHANGESET_LOCK.key,
      REGISTRY_CHANGESET_LOCK.ttlMs,
      async () => {
        const operation = await define(await this.store.load());
        await this.apply(`${operation.kind}:${randomUUID()}`, [operation], {
          logged: true,
        });
      },
    );
    if (outcome.status === 'busy') {
      throw new BusinessError(
        'SCHEMA_CHANGE_IN_PROGRESS',
        'Another schema change is running; retry later',
        409,
      );
    }
    await this.store.invalidate();
  }

  async apply(
    name: string,
    operations: readonly ChangesetOperation[],
    options: { readonly logged: boolean },
  ): Promise<void> {
    if (options.logged) {
      await this.knex('changeset_log').insert({
        name,
        status: 'pending',
        operations: encodeOperations(operations),
        ddl_done: 0,
      });
    }
    await this.execute(name, operations, 0, options.logged);
  }

  async recoverPending(): Promise<RecoveredChangeset[]> {
    const pending = pendingRowsSchema.parse(
      await this.knex('changeset_log')
        .where({ status: 'pending' })
        .orderBy('id'),
    );
    const results: RecoveredChangeset[] = [];
    for (const { name, operations, ddl_done } of pending) {
      try {
        await this.execute(name, decodeOperations(operations), ddl_done, true);
        results.push({ name, status: 'applied' });
      } catch (error) {
        results.push({
          name,
          status: 'failed',
          message: errorMessageOf(error),
        });
      }
    }
    if (results.length > 0) {
      await this.store.invalidate();
    }
    return results;
  }

  private async execute(
    name: string,
    operations: readonly ChangesetOperation[],
    skippedStatements: number,
    logged: boolean,
  ): Promise<void> {
    const log = (connection: Knex) =>
      connection('changeset_log').where({ name });
    try {
      const statements = operations.flatMap((operation) =>
        ddlStatementsFor(this.knex, operation),
      );
      for (const [index, { sql, bindings }] of statements.entries()) {
        if (index < skippedStatements) {
          continue;
        }
        await this.knex.raw(sql, bindings);
        if (logged) {
          await log(this.knex).update({ ddl_done: index + 1 });
        }
      }
      await this.knex.transaction(async (transaction) => {
        for (const operation of operations) {
          await writeRegistry(transaction, operation);
        }
        if (logged) {
          await log(transaction).update({ status: 'applied' });
        }
      });
    } catch (error) {
      if (logged) {
        await log(this.knex).update({
          status: 'failed',
          error_message: errorMessageOf(error),
        });
      }
      throw error;
    }
  }
}

async function writeRegistry(
  knex: Knex,
  operation: ChangesetOperation,
): Promise<void> {
  const tables = () => knex('table_registry');
  const columns = () => knex('column_registry');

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
    await tables().where({ id: tableId }).delete();
    return;
  }
  await tables().where({ id: tableId }).increment('version');
  switch (operation.kind) {
    case 'renameTable':
      await tables().where({ id: tableId }).update({ name: operation.newName });
      await columns()
        .where({ reference_table: operation.tableName })
        .update({ reference_table: operation.newName });
      return;
    case 'addColumn':
      await columns().insert(columnInsertRow(tableId, operation.column));
      return;
    case 'renameColumn':
      await columns()
        .where({ table_id: tableId, name: operation.columnName })
        .update({ name: operation.newName });
      return;
    case 'dropColumn':
      await columns()
        .where({ table_id: tableId, name: operation.columnName })
        .delete();
      return;
  }
}

async function tableIdOf(knex: Knex, name: string): Promise<string> {
  const row: unknown = await knex('table_registry').where({ name }).first('id');
  return z.object({ id: z.coerce.string() }).parse(row).id;
}

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 255) : 'unknown error';
}
