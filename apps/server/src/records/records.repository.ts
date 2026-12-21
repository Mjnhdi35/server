import { randomUUIDv7 } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { z } from '@monorepo/validation';
import { KNEX } from '../database/knex.js';
import { COLUMN_TYPES, type StoredValue } from '../registry/column-type.js';
import { keyColumnOf, type StoredTable } from '../registry/table-definition.js';
import {
  readRecordRow,
  type RecordRow,
  type RecordValue,
} from './record-codec.js';
import {
  MAX_PAGE_SIZE,
  type Condition,
  type ListQuery,
  type Relation,
  type Selection,
} from './records-query.js';

const rowsSchema = z.array(z.record(z.string(), z.unknown()));

const COMPARISONS = {
  eq: '=',
  neq: '<>',
  lt: '<',
  lte: '<=',
  gt: '>',
  gte: '>=',
} as const;

/**
 * Every registered table has the primary key `id`: a bigint the database assigns, or a uuid this
 * repository assigns. Values cross into SQL through `toStored`, and back through `readRecordRow`.
 */
@Injectable()
export class RecordsRepository {
  constructor(@Inject(KNEX) private readonly knex: Knex) {}

  async insert(
    table: StoredTable,
    values: Record<string, RecordValue>,
  ): Promise<string> {
    const stored = toStored(table, values);
    if (keyColumnOf(table).type === 'uuid') {
      const id = randomUUIDv7();
      await this.knex(table.name).insert({
        ...stored,
        id: storedKey(table, id),
      });
      return id;
    }
    const [id] = await this.knex(table.name).insert(stored);
    return String(id);
  }

  async findById(
    table: StoredTable,
    id: string,
    selection: Selection,
  ): Promise<RecordRow | null> {
    const [row] = await this.read(
      table,
      selection,
      this.rows(table)
        .where({ id: storedKey(table, id) })
        .limit(1),
    );
    return row?.record ?? null;
  }

  /** Reads one record more than the limit, to tell whether another page follows. */
  async list(
    table: StoredTable,
    query: ListQuery,
  ): Promise<{ items: RecordRow[]; nextCursor: string | null }> {
    const builder = this.rows(table).limit(query.limit + 1);
    for (const condition of query.conditions) {
      applyCondition(builder, table, condition);
    }
    if (query.after !== null) {
      builder.where('id', '>', storedKey(table, query.after));
    }
    for (const { column, direction } of query.sort) {
      builder.orderBy(column, direction);
    }
    // Equal sort values have no fixed order in MySQL, so pages could repeat a record.
    builder.orderBy('id');
    if (query.offset !== null) {
      builder.offset(query.offset);
    }
    const rows = await this.read(table, query.selection, builder);
    const page = rows.slice(0, query.limit);
    const isCursorPage = query.sort.length === 0 && query.offset === null;
    return {
      items: page.map(({ record }) => record),
      nextCursor:
        isCursorPage && rows.length > query.limit
          ? (page.at(-1)?.id ?? null)
          : null,
    };
  }

  async update(
    table: StoredTable,
    id: string,
    values: Record<string, RecordValue>,
  ): Promise<void> {
    if (Object.keys(values).length > 0) {
      await this.rows(table)
        .where({ id: storedKey(table, id) })
        .update(toStored(table, values));
    }
  }

  /** Marks the record deleted when the table has a soft-delete column (ADR-0011). */
  async delete(table: StoredTable, id: string): Promise<boolean> {
    const record = this.rows(table).where({ id: storedKey(table, id) });
    const changed =
      table.softDeleteColumn === null
        ? await record.delete()
        : await record.update({ [table.softDeleteColumn]: new Date() });
    return changed > 0;
  }

  /** The rows of a table that are not marked deleted. */
  private rows(table: StoredTable): Knex.QueryBuilder {
    const builder = this.knex(table.name);
    return table.softDeleteColumn === null
      ? builder
      : builder.whereNull(table.softDeleteColumn);
  }

  /**
   * Reads the rows of `builder`, then the related records of each relation with one query per
   * relation, so a parent row is never repeated as it would be in a join.
   */
  private async read(
    table: StoredTable,
    { fields, relations }: Selection,
    builder: Knex.QueryBuilder,
    extraColumns: readonly string[] = [],
  ): Promise<ReadRow[]> {
    const key = keyColumnOf(table);
    const names = new Set([
      key.name,
      ...fields.map((field) => field.name),
      ...extraColumns,
    ]);
    const rows = rowsSchema
      .parse(await builder.select([...names]))
      .map((raw) => ({
        id: readKey(table, raw[key.name]),
        raw,
        record: readRecordRow(fields, raw),
      }));
    for (const relation of relations) {
      if (relation.kind === 'manyToOne') {
        await this.readManyToOne(rows, relation);
      } else {
        await this.readOneToMany(rows, table, relation);
      }
    }
    return rows;
  }

  private async readManyToOne(
    rows: readonly ReadRow[],
    relation: Extract<Relation, { kind: 'manyToOne' }>,
  ): Promise<void> {
    const ids = rows
      .map(({ record }) => record[relation.field])
      .filter((id) => typeof id === 'string');
    const related = new Map(
      ids.length === 0
        ? []
        : (
            await this.read(
              relation.table,
              relation.selection,
              this.rows(relation.table).whereIn(
                'id',
                [...new Set(ids)].map((id) => storedKey(relation.table, id)),
              ),
            )
          ).map(({ id, record }) => [id, record]),
    );
    for (const { record } of rows) {
      const id = record[relation.field];
      record[relation.field] =
        typeof id === 'string' ? (related.get(id) ?? null) : null;
    }
  }

  /** Reads at most MAX_PAGE_SIZE related records per parent, ordered by id. */
  private async readOneToMany(
    rows: readonly ReadRow[],
    table: StoredTable,
    relation: Extract<Relation, { kind: 'oneToMany' }>,
  ): Promise<void> {
    const children =
      rows.length === 0
        ? []
        : await this.read(
            relation.table,
            relation.selection ?? { fields: [], relations: [] },
            this.knex
              .from(
                this.rows(relation.table)
                  .select('*')
                  .rowNumber(RANK, 'id', relation.column)
                  .whereIn(
                    relation.column,
                    rows.map(({ id }) => storedKey(table, id)),
                  )
                  .as('ranked'),
              )
              .where(RANK, '<=', MAX_PAGE_SIZE)
              .orderBy('id'),
            [relation.column],
          );
    const byParent = new Map<string, (RecordRow | string)[]>();
    for (const child of children) {
      const parentId = readKey(table, child.raw[relation.column]);
      byParent.set(parentId, [
        ...(byParent.get(parentId) ?? []),
        relation.selection === null ? child.id : child.record,
      ]);
    }
    for (const { id, record } of rows) {
      const related = byParent.get(id) ?? [];
      record[relation.field] = relation.isSingle
        ? (related[0] ?? null)
        : related;
    }
  }
}

type ReadRow = {
  readonly id: string;
  readonly raw: Record<string, unknown>;
  readonly record: RecordRow;
};

const RANK = 'relation_rank';

function toStored(
  table: StoredTable,
  values: Record<string, RecordValue>,
): Record<string, StoredValue | null> {
  return Object.fromEntries(
    Object.entries(values).map(([name, value]) => [
      name,
      storedValue(table, name, value),
    ]),
  );
}

function storedValue(
  table: StoredTable,
  name: string,
  value: RecordValue,
): StoredValue | null {
  const column = table.columns.find((candidate) => candidate.name === name);
  if (column === undefined) {
    throw new Error(`${table.name} has no column ${name}`);
  }
  return value === null ? null : COLUMN_TYPES[column.type].write(value);
}

function storedKey(table: StoredTable, id: string): StoredValue {
  return COLUMN_TYPES[keyColumnOf(table).type].write(id);
}

function readKey(table: StoredTable, stored: unknown): string {
  const id = COLUMN_TYPES[keyColumnOf(table).type].read(stored);
  if (id === undefined) {
    throw new Error(`The key of ${table.name} has an unexpected value`);
  }
  return String(id);
}

function applyCondition(
  builder: Knex.QueryBuilder,
  table: StoredTable,
  condition: Condition,
): void {
  const stored = (value: RecordValue) =>
    storedValue(table, condition.column, value);
  switch (condition.operator) {
    case 'null':
      if (condition.isNull) {
        builder.whereNull(condition.column);
      } else {
        builder.whereNotNull(condition.column);
      }
      return;
    case 'in':
      builder.whereIn(condition.column, condition.values.map(stored));
      return;
    case 'contains':
      // Not whereLike(): it forces a utf8 collation, which a utf8mb4 column rejects.
      builder.where(
        condition.column,
        'like',
        `%${String(condition.value).replace(/[\\%_]/g, '\\$&')}%`,
      );
      return;
    default:
      builder.where(
        condition.column,
        COMPARISONS[condition.operator],
        stored(condition.value),
      );
  }
}
