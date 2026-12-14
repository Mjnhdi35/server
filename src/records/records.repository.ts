import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import { z } from 'zod';
import { quoteIdentifier } from '../registry/mysql-identifiers.js';
import type {
  PlannedColumn,
  RegisteredTable,
} from '../registry/table-definition.js';
import {
  readRecordRow,
  type RecordRow,
  type RecordValue,
} from './record-codec.js';

const writeResultSchema = z.object({
  affectedRows: z.number().int(),
  insertId: z.number().int(),
});

export type ListPage = {
  readonly afterId: string | null;
  readonly limit: number;
  readonly filter: {
    readonly column: PlannedColumn;
    readonly value: RecordValue;
  } | null;
};

@Injectable()
export class RecordsRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async insert(
    table: RegisteredTable,
    values: Record<string, RecordValue>,
  ): Promise<string> {
    const names = Object.keys(values);
    const columns = names.map(quoteIdentifier).join(', ');
    const placeholders = names.map(() => '?').join(', ');
    const sql =
      names.length === 0
        ? `INSERT INTO ${quoteIdentifier(table.name)} () VALUES ()`
        : `INSERT INTO ${quoteIdentifier(table.name)} (${columns}) VALUES (${placeholders})`;
    const result = writeResultSchema.parse(
      await this.dataSource.query(sql, Object.values(values)),
    );
    return String(result.insertId);
  }

  async findById(
    table: RegisteredTable,
    primaryKey: PlannedColumn,
    id: string,
  ): Promise<RecordRow | null> {
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT ${selectList(table)} FROM ${quoteIdentifier(table.name)} WHERE ${quoteIdentifier(primaryKey.name)} = ?`,
      [id],
    );
    const row = rows[0];
    return row === undefined ? null : readRecordRow(table, row);
  }

  async list(
    table: RegisteredTable,
    primaryKey: PlannedColumn,
    page: ListPage,
  ): Promise<RecordRow[]> {
    const conditions: string[] = [];
    const parameters: RecordValue[] = [];
    if (page.afterId !== null) {
      conditions.push(`${quoteIdentifier(primaryKey.name)} > ?`);
      parameters.push(page.afterId);
    }
    if (page.filter !== null) {
      conditions.push(`${quoteIdentifier(page.filter.column.name)} = ?`);
      parameters.push(page.filter.value);
    }
    const where =
      conditions.length === 0 ? '' : `WHERE ${conditions.join(' AND ')}`;
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT ${selectList(table)} FROM ${quoteIdentifier(table.name)} ${where} ORDER BY ${quoteIdentifier(primaryKey.name)} LIMIT ${page.limit}`,
      parameters,
    );
    return rows.map((row) => readRecordRow(table, row));
  }

  async update(
    table: RegisteredTable,
    primaryKey: PlannedColumn,
    id: string,
    values: Record<string, RecordValue>,
  ): Promise<void> {
    const names = Object.keys(values);
    if (names.length === 0) {
      return;
    }
    const assignments = names
      .map((name) => `${quoteIdentifier(name)} = ?`)
      .join(', ');
    await this.dataSource.query(
      `UPDATE ${quoteIdentifier(table.name)} SET ${assignments} WHERE ${quoteIdentifier(primaryKey.name)} = ?`,
      [...Object.values(values), id],
    );
  }

  async delete(
    table: RegisteredTable,
    primaryKey: PlannedColumn,
    id: string,
  ): Promise<boolean> {
    const result = writeResultSchema.parse(
      await this.dataSource.query(
        `DELETE FROM ${quoteIdentifier(table.name)} WHERE ${quoteIdentifier(primaryKey.name)} = ?`,
        [id],
      ),
    );
    return result.affectedRows > 0;
  }
}

function selectList(table: RegisteredTable): string {
  return table.columns.map((column) => quoteIdentifier(column.name)).join(', ');
}
