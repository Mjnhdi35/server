import type { PermissionName } from '../roles/roles.constants.js';

export function isRegistryTable(tableName: string): boolean {
  return tableName === 'table_registry' || tableName === 'column_registry';
}

export function recordsPermission(
  tableName: string,
  action: 'read' | 'write',
): PermissionName {
  return isRegistryTable(tableName) ? `schema:${action}` : `records:${action}`;
}
