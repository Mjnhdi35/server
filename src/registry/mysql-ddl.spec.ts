import { ddlStatementsFor } from './mysql-ddl.js';
import type { ChangesetOperation } from './changeset-operation.js';
import type { PlannedColumn, PlannedTable } from './table-definition.js';

function column(
  overrides: Partial<PlannedColumn> & Pick<PlannedColumn, 'name' | 'type'>,
): PlannedColumn {
  return {
    isRequired: false,
    isUnique: false,
    isPrimaryKey: false,
    isAutoIncrement: false,
    position: 0,
    ...overrides,
  };
}

const customers: PlannedTable = {
  name: 'customers',
  description: null,
  isSystem: false,
  columns: [
    column({
      name: 'id',
      type: 'bigint',
      isRequired: true,
      isPrimaryKey: true,
      isAutoIncrement: true,
      position: 0,
    }),
    column({
      name: 'email',
      type: 'string',
      isRequired: true,
      isUnique: true,
      position: 1,
    }),
    column({ name: 'age', type: 'integer', position: 2 }),
  ],
};

describe('ddlStatementsFor', () => {
  it('creates a table with a primary key, an auto increment column and a nullable column', () => {
    const operation: ChangesetOperation = {
      kind: 'createTable',
      table: customers,
    };

    expect(ddlStatementsFor(operation)).toEqual([
      'CREATE TABLE `customers` (`id` bigint unsigned NOT NULL AUTO_INCREMENT, `email` varchar(255) NOT NULL, `age` int NULL, PRIMARY KEY (`id`), UNIQUE KEY `uq_customers_email` (`email`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci',
    ]);
  });

  it('adds the table-level unique constraints to the create statement', () => {
    const table: PlannedTable = {
      ...customers,
      name: 'memberships',
      columns: [
        column({
          name: 'customer_id',
          type: 'bigint',
          isRequired: true,
          position: 0,
        }),
        column({ name: 'plan', type: 'string', isRequired: true, position: 1 }),
      ],
      uniqueConstraints: [['customer_id', 'plan']],
    };

    const [statement] = ddlStatementsFor({ kind: 'createTable', table });

    expect(statement).toContain(
      'UNIQUE KEY `uq_memberships_customer_id_plan` (`customer_id`, `plan`)',
    );
  });

  it('adds a foreign key with ON DELETE CASCADE for a reference', () => {
    const table: PlannedTable = {
      ...customers,
      name: 'orders',
      columns: [
        column({
          name: 'customer_id',
          type: 'bigint',
          isRequired: true,
          position: 0,
          references: { table: 'customers', column: 'id', onDelete: 'cascade' },
        }),
      ],
    };

    const [statement] = ddlStatementsFor({ kind: 'createTable', table });

    expect(statement).toContain(
      'CONSTRAINT `fk_orders_customer_id` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE CASCADE',
    );
  });

  it('keeps every generated key name within the 64 character limit of MySQL', () => {
    const longName = 'a'.repeat(60);
    const table: PlannedTable = {
      ...customers,
      name: longName,
      columns: [
        column({
          name: 'b'.repeat(60),
          type: 'string',
          isUnique: true,
          position: 0,
        }),
        column({
          name: 'c'.repeat(60),
          type: 'bigint',
          isRequired: true,
          position: 1,
          references: {
            table: 'd'.repeat(60),
            column: 'id',
            onDelete: 'cascade',
          },
        }),
      ],
    };

    const [statement] = ddlStatementsFor({ kind: 'createTable', table });
    const names = [...statement.matchAll(/(?:KEY|CONSTRAINT) `([^`]+)`/g)].map(
      (match) => match[1] ?? '',
    );

    expect(names).toHaveLength(2);
    for (const name of names) {
      expect(name.length).toBeLessThanOrEqual(64);
    }
  });

  it('adds a column to an existing table with ALTER TABLE', () => {
    const operation: ChangesetOperation = {
      kind: 'addColumn',
      tableName: 'customers',
      column: column({
        name: 'active',
        type: 'boolean',
        isRequired: true,
        position: 3,
      }),
    };

    expect(ddlStatementsFor(operation)).toEqual([
      'ALTER TABLE `customers` ADD COLUMN `active` tinyint(1) NOT NULL',
    ]);
  });

  it('adds a unique key after adding a unique column', () => {
    const operation: ChangesetOperation = {
      kind: 'addColumn',
      tableName: 'customers',
      column: column({
        name: 'phone',
        type: 'string',
        isUnique: true,
        position: 3,
      }),
    };

    expect(ddlStatementsFor(operation)).toEqual([
      'ALTER TABLE `customers` ADD COLUMN `phone` varchar(255) NULL',
      'ALTER TABLE `customers` ADD UNIQUE KEY `uq_customers_phone` (`phone`)',
    ]);
  });

  it('returns no DDL for registry row operations', () => {
    const operation: ChangesetOperation = {
      kind: 'bumpTableVersion',
      tableName: 'customers',
    };

    expect(ddlStatementsFor(operation)).toEqual([]);
  });
});
