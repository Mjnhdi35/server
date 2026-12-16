import type { ExecutionContext } from '@nestjs/common';
import { Policy } from '@nestjs/authorization';
import type { Request } from 'express';
import { SchemaStore } from '../registry/schema-store.js';
import type { AuthUser } from '../users/users.repository.js';
import type { TableAction } from './table-action.js';
import { TableAccess } from './table-access.js';

const ACTION_BY_METHOD: Readonly<Record<string, TableAction>> = {
  GET: 'read',
  POST: 'create',
  PATCH: 'update',
  DELETE: 'delete',
};

/** The arguments of `TablePolicy.can` for a request to `/api/:table`. */
export function tableRequest(
  context: ExecutionContext,
): [table: string, action: TableAction, fields: unknown] {
  const request = context
    .switchToHttp()
    .getRequest<Request<{ table: string }>>();
  const action = ACTION_BY_METHOD[request.method];
  if (action === undefined) {
    throw new Error(`No table action for ${request.method}`);
  }
  return [request.params.table, action, request.query.fields];
}

@Policy()
export class TablePolicy {
  constructor(
    private readonly access: TableAccess,
    private readonly schema: SchemaStore,
  ) {}

  /**
   * A user may act on a table when one of their roles allows it. Reading a referenced record
   * through `fields`, such as `role_id.name`, also needs read on the referenced table.
   */
  async can(
    user: AuthUser | null,
    table: string,
    action: TableAction,
    fields: unknown,
  ): Promise<boolean> {
    if (user === null) {
      return false;
    }
    const tables = [table, ...(await this.referencedTables(table, fields))];
    const results = await Promise.all(
      tables.map((name, index) =>
        this.access.can(user.id, name, index === 0 ? action : 'read'),
      ),
    );
    return results.every(Boolean);
  }

  private async referencedTables(
    tableName: string,
    fields: unknown,
  ): Promise<string[]> {
    if (typeof fields !== 'string') {
      return [];
    }
    const table = (await this.schema.get()).get(tableName);
    const names = fields
      .split(',')
      .filter((field) => field.includes('.'))
      .map((field) => field.slice(0, field.indexOf('.')));
    return [
      ...new Set(
        names.flatMap((name) => {
          const column = table?.columns.find(
            (candidate) => candidate.name === name,
          );
          return column?.references === undefined
            ? []
            : [column.references.table];
        }),
      ),
    ];
  }
}
