import type { Knex } from 'knex';
import {
  createdAtColumn,
  updatedAtColumn,
} from '../../database/schema-columns.js';
import { addColumn } from '../../schema/create-table.js';
import type { BootstrapModel, ColumnModel, TableModel } from './models.js';

const DELETE_ACTIONS = {
  restrict: 'RESTRICT',
  cascade: 'CASCADE',
  set_null: 'SET NULL',
} as const;

/** Creates the physical system tables that the database does not have yet. */
export class TableBuilder {
  constructor(private readonly knex: Knex) {}

  /** Tables first, then foreign keys, so tables that reference each other can exist. */
  async createMissing(document: BootstrapModel): Promise<void> {
    for (const table of document.tables) {
      if (!(await this.knex.schema.hasTable(table.name))) {
        await this.knex.schema.createTable(table.name, (builder) => {
          defineSystemTable(this.knex, builder, table);
        });
      }
    }
    const existing = await this.foreignKeyNames();
    for (const table of document.tables) {
      const missing = document
        .foreignKeysOf(table)
        .filter((key) => !existing.has(key.name));
      if (missing.length > 0) {
        await this.knex.schema.alterTable(table.name, (builder) => {
          for (const key of missing) {
            builder
              .foreign([...key.columns], key.name)
              .references([...key.referencedColumns])
              .inTable(key.references)
              .onDelete(DELETE_ACTIONS[key.onDelete]);
          }
        });
      }
    }
  }

  private async foreignKeyNames(): Promise<ReadonlySet<string>> {
    const names: unknown[] = await this.knex(
      'information_schema.REFERENTIAL_CONSTRAINTS',
    )
      .whereRaw('CONSTRAINT_SCHEMA = database()')
      .pluck('CONSTRAINT_NAME');
    return new Set(names.map(String));
  }
}

export function defineSystemTable(
  knex: Knex,
  builder: Knex.CreateTableBuilder,
  table: TableModel,
): void {
  for (const column of table.columns) {
    defineColumn(knex, builder, table.name, column);
  }
  for (const columns of table.uniqueSets()) {
    builder.unique([...columns], {
      indexName: `UQ_${table.name}_${columns.join('_')}`,
    });
  }
}

function defineColumn(
  knex: Knex,
  builder: Knex.CreateTableBuilder,
  tableName: string,
  column: ColumnModel,
): void {
  const { shape } = column;
  if (shape.default === 'now') {
    createdAtColumn(knex, builder, shape.name);
    return;
  }
  if (shape.default === 'now_on_update') {
    updatedAtColumn(knex, builder, shape.name);
    return;
  }
  if (shape.isPrimaryKey && shape.isAutoIncrement) {
    builder.bigIncrements(shape.name, { primaryKey: true });
    return;
  }
  const physical = addColumn(builder, {
    name: shape.name,
    type: shape.type,
    maxLength: shape.maxLength,
    precision: null,
    scale: null,
    enumValues: null,
    textSize: shape.textSize,
    integerSize: shape.integerSize,
    unsigned: shape.unsigned,
  });
  if (column.isNullable) {
    physical.nullable();
  } else {
    physical.notNullable();
  }
  if (shape.default !== null) {
    physical.defaultTo(shape.default);
  }
  if (shape.oneOf !== null) {
    physical.checkIn([...shape.oneOf], `CK_${tableName}_${shape.name}`);
  }
  if (shape.isPrimaryKey) {
    physical.primary();
  }
}
