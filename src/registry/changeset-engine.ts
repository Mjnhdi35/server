import type { DataSource, EntityManager } from 'typeorm';
import type { ChangesetOperation } from './changeset-operation.js';
import { ddlStatementsFor } from './mysql-ddl.js';
import type { RegistryRepository } from './registry.repository.js';

export type ApplyOptions = { readonly logged: boolean };

export class RegistryChangesetEngine {
  constructor(
    private readonly dataSource: DataSource,
    private readonly repository: RegistryRepository,
  ) {}

  async apply(
    name: string,
    operations: readonly ChangesetOperation[],
    options: ApplyOptions,
  ): Promise<void> {
    if (options.logged) {
      await this.repository.recordPendingChangeset(name);
    }

    try {
      await this.runDdl(operations);
      await this.dataSource.transaction((manager) =>
        this.writeRegistry(manager, operations),
      );
    } catch (error) {
      if (options.logged) {
        await this.repository.markChangeset(
          name,
          'failed',
          errorMessageOf(error),
        );
      }
      throw error;
    }

    if (options.logged) {
      await this.repository.markChangeset(name, 'applied', null);
    }
  }

  private async runDdl(
    operations: readonly ChangesetOperation[],
  ): Promise<void> {
    for (const operation of operations) {
      for (const statement of ddlStatementsFor(operation)) {
        await this.dataSource.query(statement);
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
