import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import type { ChangesetOperation } from './changeset-operation.js';
import { COLUMN_TYPES } from './column-type.js';
import type { PlannedColumn } from './table-definition.js';

export type Statement = {
  readonly sql: string;
  readonly bindings: readonly Knex.RawBinding[];
};

export function ddlStatementsFor(
  knex: Knex,
  operation: ChangesetOperation,
): Statement[] {
  switch (operation.kind) {
    case 'createTable':
      return knex.schema
        .createTable(operation.table.name, (builder) => {
          for (const column of operation.table.columns) {
            addColumn(builder, column);
          }
          for (const names of operation.table.uniqueConstraints ?? []) {
            builder.unique([...names]);
          }
          builder.engine('InnoDB');
          builder.charset('utf8mb4');
          builder.collate('utf8mb4_0900_ai_ci');
        })
        .toSQL();
    case 'renameTable':
      return [
        {
          sql: 'rename table ?? to ??',
          bindings: [operation.tableName, operation.newName],
        },
      ];
    case 'dropTable':
      return knex.schema.dropTable(operation.tableName).toSQL();
    case 'addColumn':
      return knex.schema
        .alterTable(operation.tableName, (builder) =>
          addColumn(builder, operation.column),
        )
        .toSQL();
    case 'renameColumn':
      // Knex renames a column by reading it back first, which toSQL() cannot express.
      return [
        {
          sql: 'alter table ?? rename column ?? to ??',
          bindings: [
            operation.tableName,
            operation.columnName,
            operation.newName,
          ],
        },
      ];
    case 'dropColumn':
      return knex.schema
        .alterTable(operation.tableName, (builder) => {
          if (operation.foreignKey !== null) {
            builder.dropForeign([], operation.foreignKey);
          }
          builder.dropColumn(operation.columnName);
        })
        .toSQL();
  }
}

function addColumn(
  builder: Knex.CreateTableBuilder,
  column: PlannedColumn,
): void {
  // Keys are written inside the column, so that creating a table stays one atomic statement.
  const type = [
    COLUMN_TYPES[column.type].mysqlType,
    ...(column.isAutoIncrement ? ['auto_increment'] : []),
    ...(column.isPrimaryKey ? ['primary key'] : []),
    ...(column.isUnique ? ['unique'] : []),
  ].join(' ');
  const definition = builder.specificType(column.name, type);
  if (column.isRequired) {
    definition.notNullable();
  } else {
    definition.nullable();
  }
  if (column.references !== undefined) {
    builder
      .foreign(column.name)
      .references(column.references.column)
      .inTable(column.references.table)
      .onDelete('CASCADE')
      // Foreign key names are shared by the whole database. A name made from the table and the
      // column would collide after a rename.
      .withKeyName(`fk_${randomUUID()}`);
  }
}
