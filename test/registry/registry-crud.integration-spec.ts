import type { DataSource } from 'typeorm';
import { RegistryRepository } from '../../src/registry/registry.repository.js';
import {
  connectRegistryTestDatabase,
  resetRegistryWithSystemTables,
} from './support/registry-database.js';

describe('registry CRUD with type checks against MySQL (integration)', () => {
  let dataSource: DataSource;
  let repository: RegistryRepository;

  beforeAll(async () => {
    dataSource = await connectRegistryTestDatabase();
    repository = new RegistryRepository(dataSource);
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await resetRegistryWithSystemTables(dataSource);
  });

  describe('table_registry', () => {
    it('does not match a name that differs only in letter case', async () => {
      await repository.insertTableRow(dataSource.manager, {
        name: 'orders',
        description: null,
        isSystem: false,
        version: 1,
      });

      expect(await repository.findTable('Orders')).toBeNull();
      expect(await repository.findTable('ORDERS')).toBeNull();
    });

    it('reads a created row back with a boolean is_system and an integer version', async () => {
      await repository.insertTableRow(dataSource.manager, {
        name: 'orders',
        description: 'Customer orders',
        isSystem: false,
        version: 1,
      });

      const table = await repository.findTable('orders');

      expect(table).toMatchObject({
        name: 'orders',
        description: 'Customer orders',
        isSystem: false,
        version: 1,
      });
      expect(typeof table?.isSystem).toBe('boolean');
      expect(typeof table?.version).toBe('number');
    });

    it('stores a null description and reads it back as null', async () => {
      await repository.insertTableRow(dataSource.manager, {
        name: 'orders',
        description: null,
        isSystem: false,
        version: 1,
      });

      expect((await repository.findTable('orders'))?.description).toBeNull();
    });

    it('updates the description from text to null and back', async () => {
      await repository.insertTableRow(dataSource.manager, {
        name: 'orders',
        description: 'first',
        isSystem: false,
        version: 1,
      });

      await repository.updateTableDescription('orders', null);
      expect((await repository.findTable('orders'))?.description).toBeNull();

      await repository.updateTableDescription('orders', 'second');
      expect((await repository.findTable('orders'))?.description).toBe(
        'second',
      );
    });

    it('increments the version as a number on each bump', async () => {
      await repository.insertTableRow(dataSource.manager, {
        name: 'orders',
        description: null,
        isSystem: false,
        version: 1,
      });

      await repository.bumpTableVersion(dataSource.manager, 'orders');
      await repository.bumpTableVersion(dataSource.manager, 'orders');

      expect((await repository.findTable('orders'))?.version).toBe(3);
    });

    it('returns null for a table that is not registered', async () => {
      expect(await repository.findTable('missing')).toBeNull();
    });

    it('rejects a second row with the same name', async () => {
      const row = {
        name: 'orders',
        description: null,
        isSystem: false,
        version: 1,
      };
      await repository.insertTableRow(dataSource.manager, row);

      await expect(
        repository.insertTableRow(dataSource.manager, row),
      ).rejects.toThrow(/Duplicate entry/);
    });
  });

  describe('column_registry', () => {
    beforeEach(async () => {
      await repository.insertTableRow(dataSource.manager, {
        name: 'orders',
        description: null,
        isSystem: false,
        version: 1,
      });
    });

    it('reads boolean flags and a reference only when the column has one', async () => {
      await repository.insertColumnRow(dataSource.manager, 'orders', {
        name: 'customer_id',
        type: 'bigint',
        isRequired: true,
        isUnique: false,
        isPrimaryKey: false,
        isAutoIncrement: false,
        position: 1,
        references: { table: 'accounts', column: 'id', onDelete: 'cascade' },
      });
      await repository.insertColumnRow(dataSource.manager, 'orders', {
        name: 'note',
        type: 'string',
        isRequired: false,
        isUnique: true,
        isPrimaryKey: false,
        isAutoIncrement: false,
        position: 2,
      });

      const columns = (await repository.findTable('orders'))?.columns ?? [];

      expect(columns[0]).toEqual({
        name: 'customer_id',
        type: 'bigint',
        isRequired: true,
        isUnique: false,
        isPrimaryKey: false,
        isAutoIncrement: false,
        position: 1,
        references: { table: 'accounts', column: 'id', onDelete: 'cascade' },
      });
      expect(columns[1]).toEqual({
        name: 'note',
        type: 'string',
        isRequired: false,
        isUnique: true,
        isPrimaryKey: false,
        isAutoIncrement: false,
        position: 2,
      });
    });

    it('rejects a second column with the same name in one table', async () => {
      const column = {
        name: 'note',
        type: 'string' as const,
        isRequired: false,
        isUnique: false,
        isPrimaryKey: false,
        isAutoIncrement: false,
        position: 1,
      };
      await repository.insertColumnRow(dataSource.manager, 'orders', column);

      await expect(
        repository.insertColumnRow(dataSource.manager, 'orders', {
          ...column,
          position: 2,
        }),
      ).rejects.toThrow(/Duplicate entry/);
    });

    it('rejects a column row whose column type was written outside the logical types', async () => {
      await dataSource.query(
        `INSERT INTO column_registry
           (table_id, name, column_type, is_required, is_unique, is_primary_key, is_auto_increment, position)
         VALUES ((SELECT id FROM table_registry WHERE name = 'orders'), 'raw', 'float', 0, 0, 0, 0, 1)`,
      );

      await expect(repository.findTable('orders')).rejects.toThrow();
    });

    it('rejects a flag column that holds a value other than 0 or 1', async () => {
      await dataSource.query(
        `INSERT INTO column_registry
           (table_id, name, column_type, is_required, is_unique, is_primary_key, is_auto_increment, position)
         VALUES ((SELECT id FROM table_registry WHERE name = 'orders'), 'raw', 'string', 2, 0, 0, 0, 1)`,
      );

      await expect(repository.findTable('orders')).rejects.toThrow();
    });

    it('removes the column rows when their table row is deleted', async () => {
      await repository.insertColumnRow(dataSource.manager, 'orders', {
        name: 'note',
        type: 'string',
        isRequired: false,
        isUnique: false,
        isPrimaryKey: false,
        isAutoIncrement: false,
        position: 1,
      });

      const countNotes = (): Promise<{ count: string }[]> =>
        dataSource.query(
          "SELECT COUNT(*) AS count FROM column_registry WHERE name = 'note'",
        );
      expect((await countNotes())[0]?.count).toBe('1');

      await dataSource.query(
        "DELETE FROM table_registry WHERE name = 'orders'",
      );

      expect((await countNotes())[0]?.count).toBe('0');
    });
  });
});
