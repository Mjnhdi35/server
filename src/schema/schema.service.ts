import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { BusinessError } from '../common/errors/business-error.js';
import { bootstrapDocumentSchema } from '../registry/bootstrap-document.schema.js';
import { RegistryChangesetEngine } from '../registry/changeset-engine.js';
import { RegistryCache } from '../registry/registry-cache.js';
import { ddlStatementsFor } from '../registry/mysql-ddl.js';
import { planChangeset, type PlanError } from '../registry/plan-changeset.js';
import {
  REGISTRY_CHANGESET_LOCK,
  RegistryLock,
} from '../registry/registry-lock.js';
import { assertRegistryInitialized } from '../registry/registry-availability.js';
import { RegistryRepository } from '../registry/registry.repository.js';
import type { RegisteredTable } from '../registry/table-definition.js';
import {
  addColumnDocument,
  createTableDocument,
  type DocumentInput,
} from './schema-document.js';
import type { CreateTableInput, UserColumnInput } from './schema.input.js';

export type SchemaChange =
  | { readonly status: 'applied'; readonly table: RegisteredTable }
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

  async listTables(): Promise<RegisteredTable[]> {
    await assertRegistryInitialized(this.repository);
    return this.repository.loadTables();
  }

  async getTable(name: string): Promise<RegisteredTable> {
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
    if ((await this.repository.findTable(input.name)) !== null) {
      throw new BusinessError(
        'TABLE_EXISTS',
        `Table already exists: ${input.name}`,
        409,
      );
    }
    return this.change(
      `create-table:${input.name}`,
      input.name,
      createTableDocument(input),
      options,
    );
  }

  async addColumn(
    tableName: string,
    input: UserColumnInput,
    options: SchemaChangeOptions,
  ): Promise<SchemaChange> {
    await assertRegistryInitialized(this.repository);
    const table = await this.getTable(tableName);
    if (table.columns.some((column) => column.name === input.name)) {
      throw new BusinessError(
        'COLUMN_EXISTS',
        `Column already exists: ${tableName}.${input.name}`,
        409,
      );
    }
    return this.change(
      `add-column:${tableName}.${input.name}`,
      tableName,
      addColumnDocument(table, input),
      options,
    );
  }

  private async change(
    label: string,
    tableName: string,
    document: DocumentInput,
    options: SchemaChangeOptions,
  ): Promise<SchemaChange> {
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
    if (options.dryRun) {
      return {
        status: 'preview',
        statements: plan.operations.flatMap(ddlStatementsFor),
      };
    }
    const outcome = await this.lock.runExclusive(
      REGISTRY_CHANGESET_LOCK.key,
      REGISTRY_CHANGESET_LOCK.ttlMs,
      () =>
        this.engine.apply(`${label}:${randomUUID()}`, plan.operations, {
          logged: true,
        }),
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
