import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { encodeOperations } from './changeset-operation-codec.js';
import type { ChangesetOperation } from './changeset-operation.js';
import { ddlStatementsFor } from './mysql-ddl.js';
import { RegistryRepository } from './registry.repository.js';

export type ApplyOptions = { readonly logged: boolean };

export type RecoveredChangeset =
  | { readonly name: string; readonly status: 'applied' }
  | {
      readonly name: string;
      readonly status: 'failed';
      readonly message: string;
    };

export class RegistryChangesetEngine {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly repository: RegistryRepository,
  ) {}

  async apply(
    name: string,
    operations: readonly ChangesetOperation[],
    options: ApplyOptions,
  ): Promise<void> {
    if (options.logged) {
      await this.repository.recordPendingChangeset(
        name,
        encodeOperations(operations),
      );
    }
    await this.execute(name, operations, 0, options.logged);
  }

  async recoverPending(): Promise<RecoveredChangeset[]> {
    const pending = await this.repository.findPendingChangesets();
    const results: RecoveredChangeset[] = [];
    for (const changeset of pending) {
      try {
        await this.execute(
          changeset.name,
          changeset.operations,
          changeset.ddlDone,
          true,
        );
        results.push({ name: changeset.name, status: 'applied' });
      } catch (error) {
        results.push({
          name: changeset.name,
          status: 'failed',
          message: errorMessageOf(error),
        });
      }
    }
    return results;
  }

  private async execute(
    name: string,
    operations: readonly ChangesetOperation[],
    skippedStatements: number,
    logged: boolean,
  ): Promise<void> {
    try {
      await this.runDdl(name, operations, skippedStatements, logged);
      await this.dataSource.transaction(async (manager) => {
        await this.writeRegistry(manager, operations);
        if (logged) {
          await this.repository.markChangeset(manager, name, 'applied', null);
        }
      });
    } catch (error) {
      if (logged) {
        await this.repository.markChangeset(
          this.dataSource.manager,
          name,
          'failed',
          errorMessageOf(error),
        );
      }
      throw error;
    }
  }

  private async runDdl(
    name: string,
    operations: readonly ChangesetOperation[],
    skippedStatements: number,
    logged: boolean,
  ): Promise<void> {
    const statements = operations.flatMap(ddlStatementsFor);
    for (const [index, statement] of statements.entries()) {
      if (index < skippedStatements) {
        continue;
      }
      await this.dataSource.query(statement);
      if (logged) {
        await this.repository.markDdlDone(name, index + 1);
      }
    }
  }

  private async writeRegistry(
    manager: EntityManager,
    operations: readonly ChangesetOperation[],
  ): Promise<void> {
    for (const operation of operations) {
      switch (operation.kind) {
        case 'createTable':
        case 'addColumn':
          break;
        case 'insertTableRow':
          await this.repository.insertTableRow(manager, operation);
          break;
        case 'insertColumnRow':
          await this.repository.insertColumnRow(
            manager,
            operation.tableName,
            operation.column,
          );
          break;
        case 'bumpTableVersion':
          await this.repository.bumpTableVersion(manager, operation.tableName);
          break;
      }
    }
  }
}

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 255) : 'unknown error';
}
