import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { KNEX } from '../database/knex.js';
import { ChangesetEngine } from '../registry/changeset-engine.js';
import {
  assertUserTable,
  requireTable,
  SchemaStore,
} from '../registry/schema-store.js';
import {
  referenceOf,
  type PlannedRelation,
} from '../registry/table-definition.js';
import { assertForeignKeyInDatabase } from './database-tables.js';
import {
  findRelationById,
  planAlias,
  planRelation,
} from './planned-relation.js';

/** Describes the foreign keys that migrations created (ADR-0009). The keys themselves stay. */
@Injectable()
export class RelationsService {
  constructor(
    @Inject(KNEX) private readonly knex: Knex,
    private readonly store: SchemaStore,
    private readonly engine: ChangesetEngine,
  ) {}

  /** Returns the id of the new relation row. */
  async create(input: PlannedRelation): Promise<string> {
    await this.engine.change(async (schema) => {
      const relation = planRelation(schema, input);
      await assertForeignKeyInDatabase(this.knex, relation);
      return { kind: 'createRelation', relation };
    });
    const table = (await this.store.get()).get(input.manyTable);
    const created =
      table === undefined ? undefined : referenceOf(table, input.manyColumn);
    if (created === undefined) {
      throw new Error(
        `Relation is not registered: ${input.manyTable}.${input.manyColumn}`,
      );
    }
    return created.id;
  }

  async setAlias(id: string, alias: string | null): Promise<void> {
    await this.engine.change((schema) => {
      const relation = findRelationById(schema, id);
      planAlias(schema, relation, alias);
      return {
        kind: 'setRelationAlias',
        manyTable: relation.manyTable,
        manyColumn: relation.manyColumn,
        oneAlias: alias,
      };
    });
  }

  async remove(id: string): Promise<void> {
    await this.engine.change((schema) => {
      const relation = findRelationById(schema, id);
      assertUserTable(requireTable(schema, relation.manyTable));
      return {
        kind: 'dropRelation',
        manyTable: relation.manyTable,
        manyColumn: relation.manyColumn,
      };
    });
  }
}
