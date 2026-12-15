import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { z } from 'zod';
import { KNEX } from '../database/knex.js';
import type { StoredTable } from '../registry/table-definition.js';
import {
  readRecordRow,
  type RecordRow,
  type RecordValue,
} from './record-codec.js';
import type { Condition, ListQuery, Selection } from './records-query.js';

const rowsSchema = z.array(z.record(z.string(), z.unknown()));

const COMPARISONS = {
  eq: '=',
  neq: '<>',
  lt: '<',
  lte: '<=',
  gt: '>',
  gte: '>=',
} as const;

/** Every registered table has the primary key `id`; see ID_COLUMN and system-tables.json. */
@Injectable()
export class RecordsRepository {
  constructor(@Inject(KNEX) private readonly knex: Knex) {}

  async insert(
    table: StoredTable,
    values: Record<string, RecordValue>,
  ): Promise<string> {
    const [id] = await this.knex(table.name).insert(values);
    return String(id);
  }

  async findById(
    table: StoredTable,
    id: string,
    selection: Selection,
  ): Promise<RecordRow | null> {
    const [row] = await this.read(
      selection,
      this.knex(table.name).where({ id }).limit(1),
    );
    return row?.record ?? null;
  }

  /** Reads one record more than the limit, to tell whether another page follows. */
  async list(
    table: StoredTable,
    query: ListQuery,
  ): Promise<{ items: RecordRow[]; nextCursor: string | null }> {
    const builder = this.knex(table.name).limit(query.limit + 1);
    for (const condition of query.conditions) {
      applyCondition(builder, condition);
    }
    if (query.after !== null) {
      builder.where('id', '>', query.after);
    }
    for (const { column, direction } of query.sort) {
      builder.orderBy(column, direction);
    }
    // Equal sort values have no fixed order in MySQL, so pages could repeat a record.
    builder.orderBy('id');
    if (query.offset !== null) {
      builder.offset(query.offset);
    }
    const rows = await this.read(query.selection, builder);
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
      await this.knex(table.name).where({ id }).update(values);
    }
  }

  async delete(table: StoredTable, id: string): Promise<boolean> {
    return (await this.knex(table.name).where({ id }).delete()) > 0;
  }

  private async read(
    { fields, relations }: Selection,
    builder: Knex.QueryBuilder,
  ): Promise<{ id: string; record: RecordRow }[]> {
    const names = new Set(['id', ...fields.map((field) => field.name)]);
    const rows = rowsSchema
      .parse(await builder.select([...names]))
      .map((raw) => ({
        id: String(raw.id),
        record: readRecordRow(fields, raw),
      }));
    for (const relation of relations) {
      const ids = rows
        .map(({ record }) => record[relation.column])
        .filter((id) => typeof id === 'string');
      const related = new Map(
        ids.length === 0
          ? []
          : (
              await this.read(
                { fields: relation.fields, relations: [] },
                this.knex(relation.table.name).whereIn('id', [...new Set(ids)]),
              )
            ).map(({ id, record }) => [id, record]),
      );
      for (const { record } of rows) {
        const id = record[relation.column];
        record[relation.column] =
          typeof id === 'string' ? (related.get(id) ?? null) : null;
      }
    }
    return rows;
  }
}

function applyCondition(
  builder: Knex.QueryBuilder,
  condition: Condition,
): void {
  switch (condition.operator) {
    case 'null':
      if (condition.isNull) {
        builder.whereNull(condition.column);
      } else {
        builder.whereNotNull(condition.column);
      }
      return;
    case 'in':
      builder.whereIn(condition.column, [...condition.values]);
      return;
    case 'contains':
      // Knex's whereLike() forces a utf8 collation, which a utf8mb4 column rejects.
      builder.whereRaw('?? like ?', [
        condition.column,
        `%${String(condition.value).replace(/[\\%_]/g, '\\$&')}%`,
      ]);
      return;
    default:
      builder.where(
        condition.column,
        COMPARISONS[condition.operator],
        condition.value,
      );
  }
}
