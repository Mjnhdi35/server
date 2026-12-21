import type { Knex } from 'knex';
import { z } from '@monorepo/validation';
import { databaseOf } from '../drop-tables.js';

// ADR-0010: the primary key moves to table_registry.primary_column_id, uniqueness to
// column_registry.unique_key, each relation onto its foreign key column and each alias into a row
// of its own, and table_permissions references its table by id. relation_registry goes away.

const LOGICAL_TYPES = [
  'string',
  'integer',
  'bigint',
  'boolean',
  'text',
  'uuid',
  'datetime',
];
const FIELD_KINDS = ['column', 'alias'];
const DELETE_RULES = ['restrict', 'cascade', 'set_null'];
const ACTIONS = ['read', 'create', 'update', 'delete'];

const SYSTEM_TABLE_DESCRIPTIONS: Record<string, string> = {
  table_registry: 'Every table the system manages, including the system tables',
  column_registry: 'Every column of every table the system manages',
  changeset_log: 'Every change made to the registry, oldest first',
  users: 'The people who can sign in',
  roles: 'Named sets of table permissions; an admin role passes every check',
  user_roles: 'Which user holds which role',
  table_permissions: 'Which role may do which action on which table',
};

type ColumnDescription = {
  readonly name: string;
  readonly type: string;
  readonly isRequired?: boolean;
  readonly isPrimaryKey?: boolean;
  readonly uniqueKey?: string;
};

const idDescription: ColumnDescription = {
  name: 'id',
  type: 'bigint',
  isRequired: true,
  isPrimaryKey: true,
};

/** The registry rows of the three system tables this migration changes, before and after. */
const OLD_DESCRIPTIONS: Record<string, readonly ColumnDescription[]> = {
  table_registry: [
    idDescription,
    { name: 'name', type: 'string', isRequired: true, uniqueKey: 'name' },
    { name: 'description', type: 'string' },
    { name: 'is_system', type: 'boolean', isRequired: true },
    { name: 'version', type: 'integer', isRequired: true },
  ],
  column_registry: [
    idDescription,
    { name: 'table_id', type: 'bigint', isRequired: true },
    { name: 'name', type: 'string', isRequired: true },
    { name: 'column_type', type: 'string', isRequired: true },
    ...[
      'is_required',
      'is_unique',
      'is_primary_key',
      'is_auto_increment',
      'is_hidden',
      'is_readonly',
    ].map((name) => ({ name, type: 'boolean', isRequired: true })),
    { name: 'position', type: 'integer', isRequired: true },
  ],
  table_permissions: [
    idDescription,
    { name: 'role_id', type: 'uuid', isRequired: true },
    { name: 'table_name', type: 'string', isRequired: true },
    { name: 'action', type: 'string', isRequired: true },
  ],
};

const NEW_DESCRIPTIONS: Record<string, readonly ColumnDescription[]> = {
  table_registry: [
    ...(OLD_DESCRIPTIONS.table_registry ?? []),
    { name: 'primary_column_id', type: 'bigint' },
  ],
  column_registry: [
    idDescription,
    {
      name: 'table_id',
      type: 'bigint',
      isRequired: true,
      uniqueKey: 'table_id_name',
    },
    {
      name: 'name',
      type: 'string',
      isRequired: true,
      uniqueKey: 'table_id_name',
    },
    { name: 'kind', type: 'string', isRequired: true },
    { name: 'column_type', type: 'string' },
    ...['is_required', 'is_auto_increment', 'is_hidden', 'is_readonly'].map(
      (name) => ({ name, type: 'boolean', isRequired: true }),
    ),
    { name: 'unique_key', type: 'string' },
    { name: 'references_table_id', type: 'bigint' },
    { name: 'on_delete', type: 'string' },
    {
      name: 'inverse_of_column_id',
      type: 'bigint',
      uniqueKey: 'inverse_of_column_id',
    },
    { name: 'position', type: 'integer', isRequired: true },
  ],
  table_permissions: [
    idDescription,
    ...['role_id', 'table_id', 'action'].map((name) => ({
      name,
      type:
        name === 'role_id' ? 'uuid' : name === 'table_id' ? 'bigint' : 'string',
      isRequired: true,
      uniqueKey: 'role_id_table_id_action',
    })),
  ],
};

/** The relations between system tables that exist only from this migration on. */
const NEW_SYSTEM_RELATIONS = [
  { table: 'column_registry', column: 'references_table_id' },
  { table: 'table_permissions', column: 'table_id' },
];

const USER_ROLES_UNIQUE_KEY = 'user_id_role_id';

const idSchema = z.coerce.string();
const relationRowsSchema = z.array(
  z.object({
    many_table: z.string(),
    many_column: z.string(),
    one_table: z.string(),
    one_alias: z.string().nullable(),
  }),
);
const deleteRulesSchema = z.array(
  z.object({
    table: z.string(),
    column: z.string(),
    references: z.string(),
    rule: z.string(),
  }),
);

export async function up(knex: Knex): Promise<void> {
  const relations = relationRowsSchema.parse(
    await knex('relation_registry').orderBy('id'),
  );
  const deleteRules = await foreignKeyDeleteRules(knex);
  await assertCanNormalize(knex, relations, deleteRules);

  await knex.schema.alterTable('table_registry', (table) => {
    table
      .bigInteger('primary_column_id')
      .unsigned()
      .nullable()
      .after('version');
  });
  // Knex writes CHECK after AFTER, which MySQL rejects, so the checked columns go last.
  await knex.schema.alterTable('column_registry', (table) => {
    table
      .string('kind', 16)
      .notNullable()
      .defaultTo('column')
      .checkIn(FIELD_KINDS, 'CK_column_registry_kind');
    table.string('unique_key', 64).nullable().after('is_readonly');
    table
      .bigInteger('references_table_id')
      .unsigned()
      .nullable()
      .after('unique_key');
    table
      .string('on_delete', 16)
      .nullable()
      .checkIn(DELETE_RULES, 'CK_column_registry_on_delete');
    table
      .bigInteger('inverse_of_column_id')
      .unsigned()
      .nullable()
      .after('on_delete');
  });
  await knex.schema.alterTable('column_registry', (table) => {
    table
      .string('column_type', 255)
      .nullable()
      .checkIn(LOGICAL_TYPES, 'CK_column_registry_column_type')
      .alter();
  });
  await knex.schema.alterTable('table_permissions', (table) => {
    table.bigInteger('table_id').unsigned().nullable().after('role_id');
  });

  await unregisterTable(knex, 'relation_registry');
  await knex('table_permissions')
    .where({ table_name: 'relation_registry' })
    .delete();
  for (const [name, columns] of Object.entries(NEW_DESCRIPTIONS)) {
    await describeSystemTable(knex, name, columns, 'new');
  }

  await knex('column_registry')
    .where({ is_unique: true })
    .update({ unique_key: knex.ref('name') });
  const userRolesId = await registeredTableId(knex, 'user_roles');
  if (userRolesId !== null) {
    await knex('column_registry')
      .where({ table_id: userRolesId })
      .whereIn('name', ['user_id', 'role_id'])
      .update({ unique_key: USER_ROLES_UNIQUE_KEY });
  }
  const primaryColumns = z
    .array(z.object({ table_id: idSchema, id: idSchema }))
    .parse(
      await knex('column_registry')
        .where({ is_primary_key: true })
        .select('table_id', 'id'),
    );
  for (const { table_id, id } of primaryColumns) {
    await knex('table_registry')
      .where({ id: table_id })
      .update({ primary_column_id: id });
  }

  for (const relation of relations) {
    const manyColumn = await columnRow(
      knex,
      relation.many_table,
      relation.many_column,
    );
    const oneTableId = await requireTableId(knex, relation.one_table);
    await knex('column_registry')
      .where({ id: manyColumn.id })
      .update({
        references_table_id: oneTableId,
        on_delete: requireDeleteRule(deleteRules, relation),
      });
    if (relation.one_alias !== null) {
      await knex('column_registry').insert({
        table_id: oneTableId,
        name: relation.one_alias,
        kind: 'alias',
        column_type: null,
        is_required: false,
        is_unique: false,
        is_primary_key: false,
        is_auto_increment: false,
        is_hidden: false,
        is_readonly: false,
        inverse_of_column_id: manyColumn.id,
        position: (await lastPosition(knex, oneTableId)) + 1,
      });
    }
  }

  for (const name of await permissionTableNames(knex)) {
    const tableId =
      (await registeredTableId(knex, name)) ??
      (await registerBareSystemTable(knex, name));
    await knex('table_permissions')
      .where({ table_name: name })
      .update({ table_id: tableId });
  }

  await knex.schema.alterTable('column_registry', (table) => {
    table.dropColumns('is_unique', 'is_primary_key');
    table.unique(['table_id', 'id'], {
      indexName: 'UQ_column_registry_table_id_id',
    });
    table.unique(['id', 'references_table_id'], {
      indexName: 'UQ_column_registry_id_references_table_id',
    });
    table.unique(['inverse_of_column_id'], {
      indexName: 'UQ_column_registry_inverse_of_column_id',
    });
    table
      .foreign('references_table_id', 'FK_column_registry_references_table_id')
      .references('id')
      .inTable('table_registry')
      .onDelete('RESTRICT');
  });
  await knex.schema.alterTable('column_registry', (table) => {
    table
      .foreign(
        ['inverse_of_column_id', 'table_id'],
        'FK_column_registry_inverse_of_column',
      )
      .references(['id', 'references_table_id'])
      .inTable('column_registry')
      .onDelete('RESTRICT');
  });
  await knex.schema.alterTable('table_registry', (table) => {
    table
      .foreign(['id', 'primary_column_id'], 'FK_table_registry_primary_column')
      .references(['table_id', 'id'])
      .inTable('column_registry')
      .onDelete('RESTRICT');
  });
  // The foreign key on role_id uses the unique index, so the new index comes before the old goes.
  await knex.schema.alterTable('table_permissions', (table) => {
    table.unique(['role_id', 'table_id', 'action'], {
      indexName: 'UQ_table_permissions_role_table_id_action',
    });
  });
  await knex.schema.alterTable('table_permissions', (table) => {
    table.dropUnique(
      ['role_id', 'table_name', 'action'],
      'UQ_table_permissions_role_table_action',
    );
  });
  await knex.schema.alterTable('table_permissions', (table) => {
    table.dropColumn('table_name');
    table.bigInteger('table_id').unsigned().notNullable().alter();
    table
      .string('action', 16)
      .notNullable()
      .checkIn(ACTIONS, 'CK_table_permissions_action')
      .alter();
    table
      .foreign('table_id', 'FK_table_permissions_table_id')
      .references('id')
      .inTable('table_registry')
      .onDelete('CASCADE');
  });
  await knex.schema.dropTable('relation_registry');
}

export async function down(knex: Knex): Promise<void> {
  await assertCanRestoreFlags(knex);

  await knex.schema.createTable('relation_registry', (table) => {
    table.bigIncrements('id', { primaryKey: true });
    table.string('many_table', 64).notNullable();
    table.string('many_column', 64).notNullable();
    table.string('one_table', 64).notNullable();
    table.string('one_alias', 64).nullable();
    table.unique(['many_table', 'many_column'], {
      indexName: 'UQ_relation_registry_many_table_many_column',
    });
    table.unique(['one_table', 'one_alias'], {
      indexName: 'UQ_relation_registry_one_table_one_alias',
    });
  });
  const relations = relationRowsSchema
    .parse(
      await knex('column_registry as c')
        .join('table_registry as many', 'many.id', 'c.table_id')
        .join('table_registry as one', 'one.id', 'c.references_table_id')
        .leftJoin(
          'column_registry as alias',
          'alias.inverse_of_column_id',
          'c.id',
        )
        .orderBy('c.id')
        .select(
          'many.name as many_table',
          'c.name as many_column',
          'one.name as one_table',
          'alias.name as one_alias',
        ),
    )
    .filter(
      (relation) =>
        !NEW_SYSTEM_RELATIONS.some(
          ({ table, column }) =>
            table === relation.many_table && column === relation.many_column,
        ),
    );
  if (relations.length > 0) {
    await knex('relation_registry').insert(relations);
  }

  await knex.schema.alterTable('table_permissions', (table) => {
    table.dropForeign('table_id', 'FK_table_permissions_table_id');
    table.dropChecks('CK_table_permissions_action');
    table.string('table_name', 64).nullable().after('role_id');
  });
  const permissionTables = z
    .array(z.object({ id: idSchema, name: z.string() }))
    .parse(
      await knex('table_registry')
        .whereIn('id', knex('table_permissions').distinct('table_id'))
        .select('id', 'name'),
    );
  for (const { id, name } of permissionTables) {
    await knex('table_permissions')
      .where({ table_id: id })
      .update({ table_name: name });
  }
  await knex.schema.alterTable('table_permissions', (table) => {
    table.string('table_name', 64).notNullable().alter();
    table.unique(['role_id', 'table_name', 'action'], {
      indexName: 'UQ_table_permissions_role_table_action',
    });
  });
  await knex.schema.alterTable('table_permissions', (table) => {
    table.dropUnique(
      ['role_id', 'table_id', 'action'],
      'UQ_table_permissions_role_table_id_action',
    );
  });
  await knex.schema.alterTable('table_permissions', (table) => {
    table.dropColumn('table_id');
  });

  await knex.schema.alterTable('table_registry', (table) => {
    table.dropForeign(
      ['id', 'primary_column_id'],
      'FK_table_registry_primary_column',
    );
  });
  await knex.schema.alterTable('column_registry', (table) => {
    table.dropForeign(
      ['inverse_of_column_id', 'table_id'],
      'FK_column_registry_inverse_of_column',
    );
    table.dropForeign(
      'references_table_id',
      'FK_column_registry_references_table_id',
    );
  });
  await knex.schema.alterTable('column_registry', (table) => {
    table.dropUnique(['table_id', 'id'], 'UQ_column_registry_table_id_id');
    table.dropUnique(
      ['id', 'references_table_id'],
      'UQ_column_registry_id_references_table_id',
    );
    table.dropUnique(
      ['inverse_of_column_id'],
      'UQ_column_registry_inverse_of_column_id',
    );
    table
      .boolean('is_unique')
      .notNullable()
      .defaultTo(false)
      .after('is_required');
    table
      .boolean('is_primary_key')
      .notNullable()
      .defaultTo(false)
      .after('is_unique');
  });

  const uniqueColumns = z
    .array(
      z.object({ id: idSchema, table_id: idSchema, unique_key: z.string() }),
    )
    .parse(
      await knex('column_registry')
        .whereNotNull('unique_key')
        .select('id', 'table_id', 'unique_key'),
    );
  const setSizes = countBy(
    uniqueColumns,
    (column) => `${column.table_id}:${column.unique_key}`,
  );
  await knex('column_registry')
    .whereIn(
      'id',
      uniqueColumns
        .filter(
          (column) =>
            setSizes.get(`${column.table_id}:${column.unique_key}`) === 1,
        )
        .map((column) => column.id),
    )
    .update({ is_unique: true });
  const primaryColumnIds = z
    .array(idSchema)
    .parse(
      await knex('table_registry')
        .whereNotNull('primary_column_id')
        .pluck('primary_column_id'),
    );
  await knex('column_registry')
    .whereIn('id', primaryColumnIds)
    .update({ is_primary_key: true });

  await knex('column_registry').where({ kind: 'alias' }).delete();
  await knex.schema.alterTable('table_registry', (table) => {
    table.dropColumn('primary_column_id');
  });
  await knex.schema.alterTable('column_registry', (table) => {
    table.dropChecks([
      'CK_column_registry_kind',
      'CK_column_registry_on_delete',
      'CK_column_registry_column_type',
    ]);
  });
  await knex.schema.alterTable('column_registry', (table) => {
    table.dropColumns(
      'kind',
      'unique_key',
      'references_table_id',
      'on_delete',
      'inverse_of_column_id',
    );
    table.string('column_type', 255).notNullable().alter();
    table.boolean('is_unique').notNullable().alter();
    table.boolean('is_primary_key').notNullable().alter();
  });

  for (const [name, columns] of Object.entries(OLD_DESCRIPTIONS)) {
    await describeSystemTable(knex, name, columns, 'old');
  }
}

/**
 * Stops before any change when a fact cannot move: a relation between unknown tables or columns,
 * a relation without a foreign key in the database, two primary keys in one table, or a permission
 * on a table that is neither registered nor a system table.
 */
async function assertCanNormalize(
  knex: Knex,
  relations: z.output<typeof relationRowsSchema>,
  deleteRules: z.output<typeof deleteRulesSchema>,
): Promise<void> {
  const problems: string[] = [];
  for (const relation of relations) {
    const name = `${relation.many_table}.${relation.many_column} -> ${relation.one_table}`;
    const manyTableId = await registeredTableId(knex, relation.many_table);
    const manyColumn: unknown =
      manyTableId === null
        ? undefined
        : await knex('column_registry')
            .where({ table_id: manyTableId, name: relation.many_column })
            .first('id');
    if (manyColumn === undefined) {
      problems.push(`relation ${name}: the column is not registered`);
    }
    if ((await registeredTableId(knex, relation.one_table)) === null) {
      problems.push(`relation ${name}: the referenced table is not registered`);
    }
    if (deleteRuleOf(deleteRules, relation) === undefined) {
      problems.push(`relation ${name}: the database has no such foreign key`);
    }
  }
  const keyCounts = countBy(
    z
      .array(idSchema)
      .parse(
        await knex('column_registry')
          .where({ is_primary_key: true })
          .pluck('table_id'),
      ),
    (tableId) => tableId,
  );
  for (const [tableId, count] of keyCounts) {
    if (count > 1) {
      problems.push(`table ${tableId}: more than one primary key column`);
    }
  }
  for (const name of await permissionTableNames(knex)) {
    if (
      name !== 'relation_registry' &&
      SYSTEM_TABLE_DESCRIPTIONS[name] === undefined &&
      (await registeredTableId(knex, name)) === null
    ) {
      problems.push(
        `table_permissions on ${name}: the table is not registered`,
      );
    }
  }
  if (problems.length > 0) {
    throw new Error(
      `The registry cannot be normalized; fix these rows first:\n${problems.join('\n')}`,
    );
  }
}

async function assertCanRestoreFlags(knex: Knex): Promise<void> {
  const members = z
    .array(z.object({ table: z.string(), unique_key: z.string() }))
    .parse(
      await knex('column_registry as c')
        .join('table_registry as t', 't.id', 'c.table_id')
        .where('t.is_system', false)
        .whereNotNull('c.unique_key')
        .select('t.name as table', 'c.unique_key'),
    );
  const sets = [
    ...countBy(members, (member) => `${member.table}.${member.unique_key}`),
  ]
    .filter(([, count]) => count > 1)
    .map(([name]) => name);
  if (sets.length > 0) {
    throw new Error(
      `is_unique cannot describe a unique set of several columns: ${sets.join(', ')}`,
    );
  }
}

/** Replaces the registry rows of one system table's columns, if the table is registered. */
async function describeSystemTable(
  knex: Knex,
  name: string,
  columns: readonly ColumnDescription[],
  format: 'old' | 'new',
): Promise<void> {
  const tableId = await registeredTableId(knex, name);
  if (tableId === null) {
    return;
  }
  await knex('column_registry').where({ table_id: tableId }).delete();
  await knex('column_registry').insert(
    columns.map((column, position) => ({
      table_id: tableId,
      name: column.name,
      column_type: column.type,
      is_required: column.isRequired ?? false,
      is_auto_increment: column.isPrimaryKey ?? false,
      is_hidden: false,
      is_readonly: false,
      is_primary_key: column.isPrimaryKey ?? false,
      is_unique:
        format === 'old' &&
        column.uniqueKey !== undefined &&
        !column.isPrimaryKey,
      ...(format === 'new' ? { unique_key: column.uniqueKey ?? null } : {}),
      position,
    })),
  );
}

async function foreignKeyDeleteRules(
  knex: Knex,
): Promise<z.output<typeof deleteRulesSchema>> {
  return deleteRulesSchema.parse(
    await knex('information_schema.REFERENTIAL_CONSTRAINTS as rc')
      .join('information_schema.KEY_COLUMN_USAGE as k', (join) => {
        join
          .on('k.CONSTRAINT_SCHEMA', 'rc.CONSTRAINT_SCHEMA')
          .andOn('k.CONSTRAINT_NAME', 'rc.CONSTRAINT_NAME')
          .andOn('k.TABLE_NAME', 'rc.TABLE_NAME');
      })
      .where('rc.CONSTRAINT_SCHEMA', databaseOf(knex))
      .select(
        'k.TABLE_NAME as table',
        'k.COLUMN_NAME as column',
        'k.REFERENCED_TABLE_NAME as references',
        'rc.DELETE_RULE as rule',
      ),
  );
}

function deleteRuleOf(
  rules: z.output<typeof deleteRulesSchema>,
  relation: { many_table: string; many_column: string; one_table: string },
): string | undefined {
  const rule = rules.find(
    (candidate) =>
      candidate.table === relation.many_table &&
      candidate.column === relation.many_column &&
      candidate.references === relation.one_table,
  )?.rule;
  switch (rule) {
    case 'CASCADE':
      return 'cascade';
    case 'SET NULL':
      return 'set_null';
    case 'RESTRICT':
    case 'NO ACTION':
      return 'restrict';
    default:
      return undefined;
  }
}

function requireDeleteRule(
  rules: z.output<typeof deleteRulesSchema>,
  relation: { many_table: string; many_column: string; one_table: string },
): string {
  const rule = deleteRuleOf(rules, relation);
  if (rule === undefined) {
    throw new Error(
      `No foreign key for ${relation.many_table}.${relation.many_column}`,
    );
  }
  return rule;
}

async function permissionTableNames(knex: Knex): Promise<string[]> {
  return z
    .array(z.string())
    .parse(await knex('table_permissions').distinct().pluck('table_name'));
}

/** A system table that a permission names before the bootstrap has described it (a new database). */
async function registerBareSystemTable(
  knex: Knex,
  name: string,
): Promise<string> {
  await knex('table_registry').insert({
    name,
    description: SYSTEM_TABLE_DESCRIPTIONS[name] ?? null,
    is_system: true,
    version: 1,
  });
  return requireTableId(knex, name);
}

async function unregisterTable(knex: Knex, name: string): Promise<void> {
  const tableId = await registeredTableId(knex, name);
  if (tableId !== null) {
    await knex('table_registry').where({ id: tableId }).delete();
  }
}

async function columnRow(
  knex: Knex,
  tableName: string,
  columnName: string,
): Promise<{ id: string }> {
  return z.object({ id: idSchema }).parse(
    await knex('column_registry')
      .where({
        table_id: await requireTableId(knex, tableName),
        name: columnName,
      })
      .first('id'),
  );
}

async function lastPosition(knex: Knex, tableId: string): Promise<number> {
  const row: unknown = await knex('column_registry')
    .where({ table_id: tableId })
    .max('position as position')
    .first();
  return (
    z.object({ position: z.number().int().nullable() }).parse(row).position ??
    -1
  );
}

async function requireTableId(knex: Knex, name: string): Promise<string> {
  const tableId = await registeredTableId(knex, name);
  if (tableId === null) {
    throw new Error(`Table is not registered: ${name}`);
  }
  return tableId;
}

async function registeredTableId(
  knex: Knex,
  name: string,
): Promise<string | null> {
  const row: unknown = await knex('table_registry').where({ name }).first('id');
  return row === undefined ? null : z.object({ id: idSchema }).parse(row).id;
}

function countBy<T>(items: readonly T[], keyOf: (item: T) => string) {
  const counts = new Map<string, number>();
  for (const item of items) {
    const key = keyOf(item);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}
