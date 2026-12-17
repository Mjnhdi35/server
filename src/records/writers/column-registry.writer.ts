import { Injectable } from '@nestjs/common';
import { BusinessError } from '../../common/errors/business-error.js';
import { SchemaStore } from '../../registry/schema-store.js';
import { ColumnsService } from '../../schema/columns.service.js';
import { findRelationByAliasId } from '../../schema/planned-relation.js';
import { RelationsService } from '../../schema/relations.service.js';
import {
  createAliasInputSchema,
  createColumnInputSchema,
  fieldKindSchema,
  updateFieldInputSchema,
} from '../../schema/schema.input.js';
import { findTableById } from '../../schema/tables.service.js';
import { parseBody } from '../record-input.js';
import type { TableWriter } from './table-writer.js';

/**
 * A row of column_registry is a column or an alias (ADR-0010). Writing a column's
 * `references_table_id` describes or forgets its foreign key; an alias row names the field that
 * reads that relation from the other side.
 */
@Injectable()
export class ColumnRegistryWriter implements TableWriter {
  constructor(
    private readonly schema: SchemaStore,
    private readonly columns: ColumnsService,
    private readonly relations: RelationsService,
  ) {}

  async create(_tableName: string, body: unknown): Promise<string> {
    if (parseBody(fieldKindSchema, body).kind === 'alias') {
      const alias = parseBody(createAliasInputSchema, body);
      return this.relations.addAlias(
        alias.tableId,
        alias.name,
        alias.inverseOfColumnId,
      );
    }
    const { tableId, column } = parseBody(createColumnInputSchema, body);
    const { name } = findTableById(await this.schema.get(), tableId);
    const table = await this.columns.add(name, column);
    const added = table.columns.find(
      (candidate) => candidate.name === column.name,
    );
    if (added === undefined) {
      throw new Error(`Column is not registered: ${name}.${column.name}`);
    }
    return added.id;
  }

  async update(_tableName: string, id: string, body: unknown): Promise<void> {
    const input = parseBody(updateFieldInputSchema, body);
    const aliased = findRelationByAliasId(await this.schema.load(), id);
    if (aliased !== undefined) {
      if (
        input.references_table_id !== undefined ||
        input.format !== undefined ||
        input.label !== undefined
      ) {
        throw new BusinessError(
          'INVALID_RECORD',
          'An alias has only a name; send name',
        );
      }
      if (input.name !== undefined) {
        await this.relations.setAlias(aliased.id, input.name);
      }
      return;
    }
    if (input.name !== undefined) {
      await this.columns.rename(id, input.name);
    }
    if (input.label !== undefined || input.format !== undefined) {
      await this.columns.describe(id, {
        label: input.label,
        format: input.format,
      });
    }
    if (input.references_table_id === null) {
      await this.relations.remove(id);
    } else if (input.references_table_id !== undefined) {
      await this.relations.create(id, input.references_table_id);
    }
  }

  async remove(_tableName: string, id: string): Promise<void> {
    const aliased = findRelationByAliasId(await this.schema.load(), id);
    if (aliased !== undefined) {
      await this.relations.setAlias(aliased.id, null);
      return;
    }
    await this.columns.remove(id);
  }
}
