import { recordsPermission } from './records-permission.js';

describe('recordsPermission', () => {
  it('asks for a schema permission on the registry tables', () => {
    expect(recordsPermission('table_registry', 'read')).toBe('schema:read');
    expect(recordsPermission('column_registry', 'write')).toBe('schema:write');
  });

  it('asks for a records permission on every other table', () => {
    expect(recordsPermission('books', 'read')).toBe('records:read');
    expect(recordsPermission('books', 'write')).toBe('records:write');
  });
});
