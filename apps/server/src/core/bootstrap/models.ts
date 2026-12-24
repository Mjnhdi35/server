import type { LogicalColumnType } from '../../registry/column-type.js';
import type {
  ColumnFormat,
  ColumnLimits,
  DeleteRule,
  PlannedColumn,
  PlannedRelation,
  PlannedTable,
} from '../../registry/table-definition.js';

/** The value a column takes when an insert names none. `now_on_update` also follows updates. */
export type ColumnDefault = string | boolean;

export type ColumnShape = {
  readonly name: string;
  readonly type: LogicalColumnType;
  readonly isRequired: boolean;
  readonly uniqueKey: string | null;
  readonly isPrimaryKey: boolean;
  readonly isAutoIncrement: boolean;
  readonly isHidden: boolean;
  readonly isReadonly: boolean;
  readonly format: ColumnFormat | null;
  readonly label: string | null;
  readonly maxLength: number | null;
  readonly textSize: 'medium' | null;
  readonly integerSize: 'tiny' | null;
  readonly unsigned: boolean;
  readonly default: ColumnDefault | null;
  /** The only values the database accepts, enforced by a check constraint. */
  readonly oneOf: readonly string[] | null;
};

export type ForeignKeyShape = {
  readonly name: string;
  readonly columns: readonly string[];
  readonly references: string;
  readonly referencedColumns: readonly string[];
  readonly onDelete: DeleteRule;
};

export type TableShape = {
  readonly name: string;
  readonly description: string | null;
  readonly isSystem: boolean;
  readonly displayName: string | null;
  readonly softDeleteColumn: string | null;
  readonly columns: readonly ColumnModel[];
  /** Unique sets that the registry does not record, such as targets of composite keys. */
  readonly uniques: readonly (readonly string[])[];
  /** Foreign keys over several columns, which are not relations. */
  readonly foreignKeys: readonly ForeignKeyShape[];
};

export class ColumnModel {
  constructor(readonly shape: ColumnShape) {}

  get name(): string {
    return this.shape.name;
  }

  get isNullable(): boolean {
    return !this.shape.isRequired && this.shape.default === null;
  }

  /** What the registry records about this column. */
  toPlanned(position: number, limits: ColumnLimits): PlannedColumn {
    const { shape } = this;
    return {
      name: shape.name,
      type: shape.type,
      isRequired: shape.isRequired,
      uniqueKey: shape.uniqueKey,
      isPrimaryKey: shape.isPrimaryKey,
      isAutoIncrement: shape.isAutoIncrement,
      isHidden: shape.isHidden,
      isReadonly: shape.isReadonly,
      position,
      limits,
      format: shape.format,
      label: shape.label,
    };
  }
}

export class TableModel {
  constructor(readonly shape: TableShape) {}

  get name(): string {
    return this.shape.name;
  }

  get columns(): readonly ColumnModel[] {
    return this.shape.columns;
  }

  /** Every unique set of columns: those of the registry and the others. */
  uniqueSets(): readonly (readonly string[])[] {
    const keyed = new Map<string, string[]>();
    for (const { shape } of this.columns) {
      if (shape.uniqueKey !== null) {
        keyed.set(shape.uniqueKey, [
          ...(keyed.get(shape.uniqueKey) ?? []),
          shape.name,
        ]);
      }
    }
    return [...keyed.values(), ...this.shape.uniques];
  }

  toPlanned(columns: readonly PlannedColumn[]): PlannedTable {
    const { name, description, isSystem, displayName, softDeleteColumn } =
      this.shape;
    return {
      name,
      description,
      isSystem,
      displayName,
      softDeleteColumn,
      columns,
    };
  }
}

export class BootstrapModel {
  constructor(
    readonly tables: readonly TableModel[],
    readonly relations: readonly PlannedRelation[],
    readonly roles: readonly {
      readonly id: string;
      readonly name: string;
      readonly isAdmin: boolean;
    }[],
  ) {}

  /** The foreign keys of one table: one per relation, then the composite ones. */
  foreignKeysOf(table: TableModel): readonly ForeignKeyShape[] {
    const relations = this.relations
      .filter((relation) => relation.manyTable === table.name)
      .map((relation) => ({
        name: `FK_${relation.manyTable}_${relation.manyColumn}`,
        columns: [relation.manyColumn],
        references: relation.oneTable,
        referencedColumns: ['id'],
        onDelete: relation.onDelete,
      }));
    return [...relations, ...table.shape.foreignKeys];
  }
}
