import type { DataSource } from 'typeorm';
import { describeValue, type Described } from './describe-value.js';

type EntityMetadata = DataSource['entityMetadatas'][number];
type ColumnMetadata = EntityMetadata['columns'][number];

export type EntityColumnDescription = {
  readonly property: string;
  readonly column: string;
  readonly type: string;
  readonly designType: Described;
  readonly primary: boolean;
  readonly nullable: boolean;
  readonly selectedByDefault: boolean;
  readonly default: Described;
  readonly onUpdate: string | null;
  readonly role: 'createDate' | 'updateDate' | 'deleteDate' | 'plain';
  readonly hasTransformer: boolean;
};

export type EntityDescription = {
  readonly entity: string;
  readonly table: string;
  readonly columns: readonly EntityColumnDescription[];
  readonly uniques: readonly {
    readonly name: string;
    readonly columns: readonly string[];
  }[];
  readonly indexes: readonly {
    readonly name: string;
    readonly columns: readonly string[];
    readonly unique: boolean;
  }[];
  readonly foreignKeys: readonly {
    readonly name: string;
    readonly columns: readonly string[];
    readonly referencedEntity: string;
    readonly referencedTable: string;
    readonly referencedColumns: readonly string[];
    readonly onDelete: string | null;
    readonly onUpdate: string | null;
  }[];
  readonly relations: readonly {
    readonly property: string;
    readonly type: string;
    readonly target: string;
    readonly eager: boolean;
    readonly lazy: boolean;
  }[];
  readonly listeners: readonly {
    readonly event: string;
    readonly method: string;
  }[];
};

export function collectEntities(dataSource: DataSource): EntityDescription[] {
  return dataSource.entityMetadatas.map((entity) => ({
    entity: entity.name,
    table: entity.tableName,
    columns: entity.columns.map((column) => describeColumn(dataSource, column)),
    uniques: entity.uniques.map((unique) => ({
      name: unique.name,
      columns: unique.columns.map((column) => column.databaseName),
    })),
    indexes: entity.indices.map((index) => ({
      name: index.name,
      columns: index.columns.map((column) => column.databaseName),
      unique: index.isUnique,
    })),
    foreignKeys: entity.foreignKeys.map((foreignKey) => ({
      name: foreignKey.name,
      columns: foreignKey.columnNames,
      referencedEntity: foreignKey.referencedEntityMetadata.name,
      referencedTable: foreignKey.referencedEntityMetadata.tableName,
      referencedColumns: foreignKey.referencedColumnNames,
      onDelete: foreignKey.onDelete ?? null,
      onUpdate: foreignKey.onUpdate ?? null,
    })),
    relations: entity.relations.map((relation) => ({
      property: relation.propertyName,
      type: relation.relationType,
      target: relation.inverseEntityMetadata.name,
      eager: relation.isEager,
      lazy: relation.isLazy,
    })),
    listeners: entity.listeners.map((listener) => ({
      event: listener.type,
      method: listener.propertyName,
    })),
  }));
}

function describeColumn(
  dataSource: DataSource,
  column: ColumnMetadata,
): EntityColumnDescription {
  const target = column.target;
  return {
    property: column.propertyName,
    column: column.databaseName,
    type: columnTypeOf(dataSource, column),
    designType:
      typeof target === 'function'
        ? describeValue(
            Reflect.getMetadata(
              'design:type',
              target.prototype,
              column.propertyName,
            ),
          )
        : null,
    primary: column.isPrimary,
    nullable: column.isNullable,
    selectedByDefault: column.isSelect,
    default: describeValue(column.default),
    onUpdate: column.onUpdate ?? null,
    role: columnRoleOf(column),
    hasTransformer: column.transformer !== undefined,
  };
}

function columnTypeOf(dataSource: DataSource, column: ColumnMetadata): string {
  const type = dataSource.driver.normalizeType(column);
  const size = column.length || column.precision;
  return size ? `${type}(${size})` : type;
}

function columnRoleOf(column: ColumnMetadata): EntityColumnDescription['role'] {
  if (column.isCreateDate) return 'createDate';
  if (column.isUpdateDate) return 'updateDate';
  if (column.isDeleteDate) return 'deleteDate';
  return 'plain';
}
