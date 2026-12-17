import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { BusinessError } from '../common/errors/business-error.js';
import { KNEX } from '../database/knex.js';
import { ChangesetEngine } from '../registry/changeset-engine.js';
import {
  assertUserTable,
  requireTable,
  SchemaStore,
} from '../registry/schema-store.js';
import type { ChangesetOperation } from '../registry/changeset-operation.js';
import {
  relationsOf,
  type SchemaOverview,
  type StoredRelation,
} from '../registry/table-definition.js';
import { foreignKeyDeleteRule } from './database-tables.js';
import {
  findRelationById,
  planAlias,
  planRelation,
  type RelationInput,
} from './planned-relation.js';
import { findTableById } from './tables.service.js';

/**
 * Describes the foreign keys that migrations created, on their column_registry rows (ADR-0010).
 * A relation's id is the id of its foreign key column. The keys themselves stay.
 */
@Injectable()
export class RelationsService {
  constructor(
    @Inject(KNEX) private readonly knex: Knex,
    private readonly store: SchemaStore,
    private readonly engine: ChangesetEngine,
  ) {}

  /** Describes the foreign key held by the column `columnId`, which references `oneTableId`. */
  async create(columnId: string, oneTableId: string): Promise<void> {
    await this.engine.change(async (schema) => {
      const input = relationInput(schema, columnId, oneTableId);
      const onDelete = await foreignKeyDeleteRule(this.knex, input);
      return {
        kind: 'createRelation',
        relation: planRelation(schema, input, onDelete),
      };
    });
  }

  /** Adds the alias of the relation whose foreign key column is `columnId`; returns its row id. */
  async addAlias(
    tableId: string,
    alias: string,
    columnId: string,
  ): Promise<string> {
    await this.engine.change((schema) => {
      const relation = relationOfColumn(schema, columnId);
      if (requireTable(schema, relation.oneTable).id !== tableId) {
        throw new BusinessError(
          'INVALID_RECORD',
          `table_id: the alias of ${relation.manyTable}.${relation.manyColumn} belongs to ${relation.oneTable}`,
        );
      }
      if (relation.oneAlias !== null) {
        throw new BusinessError(
          'DUPLICATE_RECORD',
          `${relation.manyTable}.${relation.manyColumn} already has the alias ${relation.oneAlias}`,
        );
      }
      return this.aliasChange(schema, relation, alias);
    });
    const aliasId = findRelationById(await this.store.get(), columnId).aliasId;
    if (aliasId === null) {
      throw new Error(`Alias is not registered: ${alias}`);
    }
    return aliasId;
  }

  async setAlias(relationId: string, alias: string | null): Promise<void> {
    await this.engine.change((schema) =>
      this.aliasChange(schema, findRelationById(schema, relationId), alias),
    );
  }

  async remove(relationId: string): Promise<void> {
    await this.engine.change((schema) => {
      const relation = findRelationById(schema, relationId);
      assertUserTable(requireTable(schema, relation.manyTable));
      return {
        kind: 'dropRelation',
        manyTable: relation.manyTable,
        manyColumn: relation.manyColumn,
      };
    });
  }

  private aliasChange(
    schema: SchemaOverview,
    relation: StoredRelation,
    alias: string | null,
  ): ChangesetOperation {
    planAlias(schema, relation, alias);
    return {
      kind: 'setRelationAlias',
      manyTable: relation.manyTable,
      manyColumn: relation.manyColumn,
      oneAlias: alias,
    };
  }
}

function relationOfColumn(
  schema: SchemaOverview,
  columnId: string,
): StoredRelation {
  const relation = relationsOf(schema).find(({ id }) => id === columnId);
  if (relation === undefined) {
    throw new BusinessError(
      'INVALID_RECORD',
      `inverse_of_column_id: ${columnId} is not a registered foreign key column`,
    );
  }
  return relation;
}

function relationInput(
  schema: SchemaOverview,
  columnId: string,
  oneTableId: string,
): RelationInput {
  const many = [...schema.values()].find((table) =>
    table.columns.some((column) => column.id === columnId),
  );
  const column = many?.columns.find((candidate) => candidate.id === columnId);
  if (many === undefined || column === undefined) {
    throw new BusinessError(
      'COLUMN_NOT_FOUND',
      `Column not found: ${columnId}`,
    );
  }
  return {
    manyTable: many.name,
    manyColumn: column.name,
    oneTable: findTableById(schema, oneTableId).name,
    oneAlias: null,
  };
}
