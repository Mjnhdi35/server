import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { BusinessError } from '../common/errors/business-error.js';
import { bootstrapDocumentSchema } from '../registry/bootstrap-document.schema.js';
import { RegistryChangesetEngine } from '../registry/changeset-engine.js';
import { RegistryCache } from '../registry/registry-cache.js';
import { ddlStatementsFor } from '../registry/mysql-ddl.js';
import type { ChangesetOperation } from '../registry/changeset-operation.js';
import { planChangeset, type PlanError } from '../registry/plan-changeset.js';
import {
  REGISTRY_CHANGESET_LOCK,
  RegistryLock,
} from '../registry/registry-lock.js';
import {
  assertRegistryInitialized,
  assertUserTable,
} from '../registry/registry-availability.js';
import { RegistryRepository } from '../registry/registry.repository.js';
import type { StoredTable } from '../registry/table-definition.js';
import {
  addColumnDocument,
  createTableDocument,
  type DocumentInput,
} from './schema-document.js';
import type { CreateTableInput, UserColumnInput } from './schema.input.js';

export type SchemaChange =
  | { readonly status: 'applied'; readonly table: StoredTable }
  | { readonly status: 'preview'; readonly statements: readonly string[] };

export type SchemaChangeOptions = { readonly dryRun: boolean };

@Injectable()
export class SchemaService {
  constructor(
    private readonly repository: RegistryRepository,
    private readonly engine: RegistryChangesetEngine,
    private readonly lock: RegistryLock,
    private readonly cache: RegistryCache,
  ) {}

  async listTables(): Promise<StoredTable[]> {
    await assertRegistryInitialized(this.repository);
    return this.repository.loadTables();
  }

  async getTable(name: string): Promise<StoredTable> {
    await assertRegistryInitialized(this.repository);
    const table = await this.repository.findTable(name);
    if (table === null) {
      throw new BusinessError(
        'TABLE_NOT_FOUND',
        `Table not found: ${name}`,
        404,
      );
    }
    return table;
  }

  async createTable(
    input: CreateTableInput,
    options: SchemaChangeOptions,
  ): Promise<SchemaChange> {
    await assertRegistryInitialized(this.repository);
    return this.change(
      `create-table:${input.name}`,
      input.name,
      async () => {
        await this.assertNameIsFree(input.name);
        return createTableDocument(input);
      },
      options,
    );
  }

  async addColumn(
    tableName: string,
    input: UserColumnInput,
    options: SchemaChangeOptions,
  ): Promise<SchemaChange> {
    await assertRegistryInitialized(this.repository);
    return this.change(
      `add-column:${tableName}.${input.name}`,
      tableName,
      async () => {
        const table = await this.getTable(tableName);
        assertUserTable(table);
        if (table.columns.some((column) => column.name === input.name)) {
          throw new BusinessError(
            'COLUMN_EXISTS',
            `Column already exists: ${tableName}.${input.name}`,
            409,
          );
        }
        return addColumnDocument(table, input);
      },
      options,
    );
  }

  private async change(
    label: string,
    tableName: string,
    define: () => Promise<DocumentInput>,
    options: SchemaChangeOptions,
  ): Promise<SchemaChange> {
    if (options.dryRun) {
      const operations = await this.plan(await define());
      return {
        status: 'preview',
        statements: operations.flatMap(ddlStatementsFor),
      };
    }
    // The registry is read inside the lock. A plan made before it could miss a change that
    // another request has just applied.
    const outcome = await this.lock.runExclusive(
      REGISTRY_CHANGESET_LOCK.key,
      REGISTRY_CHANGESET_LOCK.ttlMs,
      async () => {
        const operations = await this.plan(await define());
        await this.engine.apply(`${label}:${randomUUID()}`, operations, {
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
    await this.cache.invalidate([tableName]);
    return { status: 'applied', table: await this.getTable(tableName) };
  }

  private async plan(
    document: DocumentInput,
  ): Promise<readonly ChangesetOperation[]> {
    const parsed = bootstrapDocumentSchema.safeParse(document);
    if (!parsed.success) {
      throw new BusinessError(
        'INVALID_DEFINITION',
        parsed.error.issues.map((issue) => issue.message).join('; '),
        422,
      );
    }
    const plan = planChangeset(parsed.data, await this.repository.loadTables());
    if (plan.status === 'rejected') {
      throw new BusinessError(
        'PLAN_REJECTED',
        plan.errors.map(describePlanError).join('; '),
        422,
      );
    }
    return plan.operations;
  }

  private async assertNameIsFree(name: string): Promise<void> {
    if ((await this.repository.findTable(name)) !== null) {
      throw new BusinessError(
        'TABLE_EXISTS',
        `Table already exists: ${name}`,
        409,
      );
    }
    if (await this.repository.hasPhysicalTable(name)) {
      throw new BusinessError(
        'TABLE_NAME_TAKEN',
        `The database already has a table named ${name} outside the registry`,
        409,
      );
    }
  }
}

function describePlanError(error: PlanError): string {
  switch (error.kind) {
    case 'columnChanged':
      return `${error.tableName}.${error.columnName} cannot change ${error.attribute}`;
    case 'referenceCycle':
      return `reference cycle between ${error.tableNames.join(', ')}`;
    case 'unsupportedColumnAddition':
      return `cannot add a key or reference column ${error.tableName}.${error.columnName}`;
    default: {
      const unreachable: never = error;
      throw new Error(`Unknown plan error: ${String(unreachable)}`);
    }
  }
}
