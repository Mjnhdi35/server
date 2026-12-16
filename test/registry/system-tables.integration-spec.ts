import { z } from 'zod';
import { bootstrapDocumentSchema } from '../../src/registry/bootstrap-document.schema.js';
import systemTables from '../../src/registry/bootstrap/system-tables.json' with { type: 'json' };
import type { LogicalColumnType } from '../../src/registry/column-type.js';
import {
  connectRegistry,
  disconnect,
  resetRegistry,
  type RegistryTestContext,
} from './support/registry-database.js';

const MYSQL_DATA_TYPES: Record<LogicalColumnType, readonly string[]> = {
  string: ['varchar'],
  integer: ['int'],
  bigint: ['bigint'],
  boolean: ['tinyint'],
  text: ['text', 'mediumtext', 'longtext'],
  uuid: ['binary'],
  datetime: ['datetime'],
};

const databaseColumnSchema = z.object({
  tableName: z.string(),
  columnName: z.string(),
  dataType: z.string(),
  nullable: z.enum(['YES', 'NO']),
});

describe('system-tables.json against the migrated database (integration)', () => {
  let context: RegistryTestContext;

  beforeAll(async () => {
    context = await connectRegistry();
    await resetRegistry(context);
  });

  afterAll(async () => {
    await disconnect(context);
  });

  it('describes every column of every system table with its MySQL type and nullability', async () => {
    const { tables } = bootstrapDocumentSchema.parse(systemTables);
    const stored = z.array(databaseColumnSchema).parse(
      await context
        .knex('information_schema.COLUMNS')
        .where('TABLE_SCHEMA', 'registry_it')
        .whereIn(
          'TABLE_NAME',
          tables.map((table) => table.name),
        )
        .select(
          'TABLE_NAME as tableName',
          'COLUMN_NAME as columnName',
          'DATA_TYPE as dataType',
          'IS_NULLABLE as nullable',
        ),
    );

    const mismatches = tables.flatMap((table) => {
      const actual = stored.filter((column) => column.tableName === table.name);
      const described = table.columns.flatMap((column) => {
        const label = `${table.name}.${column.name}`;
        const physical = actual.find(
          (candidate) => candidate.columnName === column.name,
        );
        if (physical === undefined) {
          return [`${label} is described but not in the database`];
        }
        const problems: string[] = [];
        if (!MYSQL_DATA_TYPES[column.type].includes(physical.dataType)) {
          problems.push(
            `${label} is ${column.type} in the JSON but ${physical.dataType} in the database`,
          );
        }
        if ((physical.nullable === 'NO') !== column.isRequired) {
          problems.push(
            `${label} is ${column.isRequired ? 'required' : 'optional'} in the JSON but ${physical.nullable === 'NO' ? 'NOT NULL' : 'NULL'} in the database`,
          );
        }
        return problems;
      });
      const undescribed = actual
        .filter(
          (physical) =>
            !table.columns.some(
              (column) => column.name === physical.columnName,
            ),
        )
        .map(
          (physical) =>
            `${table.name}.${physical.columnName} is in the database but not in the JSON`,
        );
      return [...described, ...undescribed];
    });

    expect(mismatches).toEqual([]);
  });
});
