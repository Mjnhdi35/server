import { z } from 'zod';
import { BusinessError } from '../common/errors/business-error.js';
import { COLUMN_TYPES } from '../registry/column-type.js';
import { requireTable } from '../registry/schema-store.js';
import {
  keyColumnOf,
  type SchemaOverview,
  type StoredColumn,
  type StoredTable,
} from '../registry/table-definition.js';
import { parseFilterValue, type RecordValue } from './record-codec.js';

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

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

export type Relation = {
  readonly column: string;
  readonly table: StoredTable;
  readonly fields: readonly StoredColumn[];
};

export type Selection = {
  readonly fields: readonly StoredColumn[];
  /** Columns whose id is replaced by fields of the record it references. */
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
  const ownNames = names.filter((name) => !name.includes('.'));
  const nestedNames = new Map<string, string[]>();
  for (const name of names.filter((candidate) => candidate.includes('.'))) {
    const [column = '', ...rest] = name.split('.');
    nestedNames.set(column, [
      ...(nestedNames.get(column) ?? []),
      rest.join('.'),
    ]);
  }
  const relations = [...nestedNames].map(([name, fields]): Relation => {
    const { references } = requireColumn(table, name);
    if (references === undefined) {
      throw invalidQuery(`${name} does not reference another table`);
    }
    const target = requireTable(schema, references.table);
    return {
      column: name,
      table: target,
      fields: columnsNamed(target, fields),
    };
  });
  return {
    fields: columnsNamed(table, [...ownNames, ...nestedNames.keys()]),
    relations,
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
