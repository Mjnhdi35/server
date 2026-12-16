import { z } from 'zod';
import { BusinessError } from '../common/errors/business-error.js';
import { COLUMN_TYPES } from '../registry/column-type.js';
import { requireTable } from '../registry/schema-store.js';
import {
  aliasOf,
  keyColumnOf,
  referenceOf,
  type SchemaOverview,
  type StoredColumn,
  type StoredTable,
} from '../registry/table-definition.js';
import { parseFilterValue, type RecordValue } from './record-codec.js';

const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
/** How many relations one path in `fields` may follow (ADR-0009 point 15). */
export const MAX_RELATION_DEPTH = 3;

const OPERATORS = [
  'eq',
  'neq',
  'lt',
  'lte',
  'gt',
  'gte',
  'in',
  'contains',
  'null',
] as const;

const digits = z.string().regex(/^\d{1,20}$/);

const listQuerySchema = z.strictObject({
  fields: z.string().optional(),
  filter: z
    .record(
      z.string(),
      z.union([z.string(), z.partialRecord(z.enum(OPERATORS), z.string())]),
    )
    .default({}),
  sort: z.string().optional(),
  limit: digits
    .transform(Number)
    .pipe(z.number().min(1).max(MAX_PAGE_SIZE))
    .default(DEFAULT_PAGE_SIZE),
  offset: digits
    .transform(Number)
    .pipe(z.number().max(Number.MAX_SAFE_INTEGER))
    .optional(),
  after: z.string().optional(),
});

const itemQuerySchema = listQuerySchema.pick({ fields: true });

type Operator = (typeof OPERATORS)[number];

export type Condition =
  | {
      readonly column: string;
      readonly operator: Exclude<Operator, 'in' | 'null'>;
      readonly value: RecordValue;
    }
  | {
      readonly column: string;
      readonly operator: 'in';
      readonly values: readonly RecordValue[];
    }
  | {
      readonly column: string;
      readonly operator: 'null';
      readonly isNull: boolean;
    };

/** A field of the response that holds related records instead of a value of the table. */
export type Relation =
  | {
      /** A foreign key column whose id is replaced by the record it points to. */
      readonly kind: 'manyToOne';
      readonly field: string;
      readonly table: StoredTable;
      readonly selection: Selection;
    }
  | {
      /** An alias that lists the records of `table` whose `column` points to this record. */
      readonly kind: 'oneToMany';
      readonly field: string;
      readonly table: StoredTable;
      readonly column: string;
      /** The foreign key is unique, so at most one record points here. */
      readonly isSingle: boolean;
      /** Null when only the ids are requested. */
      readonly selection: Selection | null;
    };

export type Selection = {
  readonly fields: readonly StoredColumn[];
  readonly relations: readonly Relation[];
};

export type ListQuery = {
  readonly selection: Selection;
  readonly conditions: readonly Condition[];
  readonly sort: readonly {
    readonly column: string;
    readonly direction: 'asc' | 'desc';
  }[];
  readonly limit: number;
  readonly offset: number | null;
  readonly after: string | null;
};

/** Turns a query string into a tree in which every name is a registered column. */
export function parseListQuery(
  raw: unknown,
  table: StoredTable,
  schema: SchemaOverview,
): ListQuery {
  const query = parseQuery(listQuerySchema, raw);
  if (
    query.after !== undefined &&
    (query.sort !== undefined || query.offset !== undefined)
  ) {
    throw invalidQuery('after works only without sort and offset');
  }
  return {
    selection: selectFields(query.fields, table, schema),
    conditions: Object.entries(query.filter).flatMap(([name, filter]) => {
      const column = requireColumn(table, name);
      return typeof filter === 'string'
        ? [parseCondition(column, 'eq', filter)]
        : OPERATORS.flatMap((operator) => {
            const text = filter[operator];
            return text === undefined
              ? []
              : [parseCondition(column, operator, text)];
          });
    }),
    sort: splitNames(query.sort).map((name) =>
      name.startsWith('-')
        ? {
            column: requireColumn(table, name.slice(1)).name,
            direction: 'desc',
          }
        : { column: requireColumn(table, name).name, direction: 'asc' },
    ),
    limit: query.limit,
    offset: query.offset ?? null,
    after: query.after === undefined ? null : parseCursor(table, query.after),
  };
}

function parseCursor(table: StoredTable, text: string): string {
  const key = keyColumnOf(table);
  const parsed = COLUMN_TYPES[key.type].input.safeParse(text);
  if (!parsed.success) {
    throw invalidQuery(`after expects an id of ${table.name}`);
  }
  return text;
}

export function parseSelection(
  raw: unknown,
  table: StoredTable,
  schema: SchemaOverview,
): Selection {
  return selectFields(parseQuery(itemQuerySchema, raw).fields, table, schema);
}

function selectFields(
  text: string | undefined,
  table: StoredTable,
  schema: SchemaOverview,
): Selection {
  const names = text === undefined ? ['*'] : splitNames(text);
  const tooDeep = names.find(
    (name) => name.split('.').length > MAX_RELATION_DEPTH + 1,
  );
  if (tooDeep !== undefined) {
    throw invalidQuery(
      `${tooDeep} follows more than ${MAX_RELATION_DEPTH} relations`,
    );
  }
  return selectPaths(names, table, schema);
}

function selectPaths(
  names: readonly string[],
  table: StoredTable,
  schema: SchemaOverview,
): Selection {
  const nestedNames = new Map<string, string[]>();
  for (const name of names.filter((candidate) => candidate.includes('.'))) {
    const [head = '', ...rest] = name.split('.');
    nestedNames.set(head, [...(nestedNames.get(head) ?? []), rest.join('.')]);
  }
  const ownNames = names.filter(
    (name) => !name.includes('.') && !nestedNames.has(name),
  );
  const aliasNames = ownNames.filter(
    (name) => aliasOf(table, name) !== undefined,
  );
  const relations = [
    ...aliasNames.map((name) => aliasRelation(table, name, null, schema)),
    ...[...nestedNames].map(([name, paths]) =>
      nestedRelation(table, name, paths, schema),
    ),
  ];
  const columnNames = [
    ...ownNames.filter((name) => !aliasNames.includes(name)),
    ...relations
      .filter((relation) => relation.kind === 'manyToOne')
      .map((relation) => relation.field),
  ];
  return { fields: columnsNamed(table, columnNames), relations };
}

function nestedRelation(
  table: StoredTable,
  name: string,
  paths: readonly string[],
  schema: SchemaOverview,
): Relation {
  if (aliasOf(table, name) !== undefined) {
    return aliasRelation(table, name, paths, schema);
  }
  const column = requireColumn(table, name);
  const reference = referenceOf(table, column.name);
  if (reference === undefined) {
    throw invalidQuery(`${name} does not reference another table`);
  }
  const target = requireTable(schema, reference.oneTable);
  return {
    kind: 'manyToOne',
    field: name,
    table: target,
    selection: selectPaths(paths, target, schema),
  };
}

function aliasRelation(
  table: StoredTable,
  alias: string,
  paths: readonly string[] | null,
  schema: SchemaOverview,
): Relation {
  const relation = aliasOf(table, alias);
  if (relation === undefined) {
    throw new Error(`${table.name} has no alias ${alias}`);
  }
  const many = requireTable(schema, relation.manyTable);
  const column = many.columns.find(
    (candidate) => candidate.name === relation.manyColumn,
  );
  return {
    kind: 'oneToMany',
    field: alias,
    table: many,
    column: relation.manyColumn,
    isSingle: column?.isUnique ?? false,
    selection: paths === null ? null : selectPaths(paths, many, schema),
  };
}

function columnsNamed(
  table: StoredTable,
  names: readonly string[],
): StoredColumn[] {
  const requested = new Set(
    names.flatMap((name) =>
      name === '*'
        ? table.columns.filter((column) => !column.isHidden)
        : [requireColumn(table, name)],
    ),
  );
  return table.columns.filter((column) => requested.has(column));
}

function parseCondition(
  column: StoredColumn,
  operator: Operator,
  text: string,
): Condition {
  const parseValue = (value: string): RecordValue => {
    const parsed = parseFilterValue(column, value);
    if (parsed === undefined) {
      throw invalidQuery(`Filter ${column.name} expects a ${column.type}`);
    }
    return parsed;
  };
  switch (operator) {
    case 'null':
      if (text !== 'true' && text !== 'false') {
        throw invalidQuery(`Filter ${column.name}[null] expects true or false`);
      }
      return { column: column.name, operator, isNull: text === 'true' };
    case 'in':
      return {
        column: column.name,
        operator,
        values: text.split(',').map(parseValue),
      };
    case 'contains':
      if (column.type !== 'string' && column.type !== 'text') {
        throw invalidQuery(`Filter ${column.name} does not hold text`);
      }
      return { column: column.name, operator, value: text };
    default:
      return { column: column.name, operator, value: parseValue(text) };
  }
}

function requireColumn(table: StoredTable, name: string): StoredColumn {
  const column = table.columns.find(
    (candidate) => candidate.name === name && !candidate.isHidden,
  );
  if (column === undefined) {
    throw invalidQuery(`${table.name} has no column ${name}`);
  }
  return column;
}

function splitNames(text: string | undefined): string[] {
  return text === undefined ? [] : text.split(',').map((name) => name.trim());
}

function parseQuery<T>(schema: z.ZodType<T>, raw: unknown): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw invalidQuery(describeIssues(parsed.error));
  }
  return parsed.data;
}

export function describeIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join('.') || 'value'}: ${issue.message}`)
    .join('; ');
}

function invalidQuery(message: string): BusinessError {
  return new BusinessError('INVALID_QUERY', message);
}
