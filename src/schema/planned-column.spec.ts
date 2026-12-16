import type {
  StoredColumn,
  StoredTable,
} from '../registry/table-definition.js';
import { idColumn, planColumn } from './planned-column.js';
import type { UserColumnInput } from './schema.input.js';

const table = (name: string, keyType: 'bigint' | 'uuid'): StoredTable => {
  const key: StoredColumn = { ...idColumn(keyType), id: `${name}-id` };
  return {
    id: name,
    name,
    description: null,
    isSystem: false,
    version: 1,
    columns: [key],
  };
};

const schema = new Map([
  ['authors', table('authors', 'uuid')],
  ['tags', table('tags', 'bigint')],
]);

const reference = (
  type: UserColumnInput['type'],
  referenceTable: string,
): UserColumnInput => ({
  name: 'ref_id',
  type,
  isRequired: false,
  isUnique: false,
  isHidden: false,
  isReadonly: false,
  referenceTable,
});

describe('idColumn', () => {
  it('makes a bigint key auto-increment and a uuid key not', () => {
    expect(idColumn('bigint')).toMatchObject({ isAutoIncrement: true });
    expect(idColumn('uuid')).toMatchObject({
      type: 'uuid',
      isAutoIncrement: false,
    });
  });
});

describe('planColumn', () => {
  it('accepts a reference of the type of the referenced key', () => {
    expect(
      planColumn(schema, 'books', 'bigint', reference('uuid', 'authors'), 1),
    ).toMatchObject({
      references: { table: 'authors', column: 'id', onDelete: 'cascade' },
    });
  });

  it('rejects a reference whose type differs from the referenced key', () => {
    expect(() =>
      planColumn(schema, 'books', 'bigint', reference('bigint', 'authors'), 1),
    ).toThrow(expect.objectContaining({ code: 'INVALID_RECORD' }));
  });

  it('uses the key type of the new table for a reference to itself', () => {
    expect(() =>
      planColumn(schema, 'books', 'uuid', reference('uuid', 'books'), 1),
    ).not.toThrow();
    expect(() =>
      planColumn(schema, 'books', 'uuid', reference('bigint', 'books'), 1),
    ).toThrow(expect.objectContaining({ code: 'INVALID_RECORD' }));
  });
});
