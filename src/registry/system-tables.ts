/**
 * The tables the system owns: the registry's own tables and the auth tables (ADR-0008). They are
 * created by migrations and described by the bootstrap, and only a system table may use the names.
 */
export const SYSTEM_TABLES = {
  table: 'table_registry',
  column: 'column_registry',
  relation: 'relation_registry',
  changesetLog: 'changeset_log',
  users: 'users',
  roles: 'roles',
  userRoles: 'user_roles',
  tablePermissions: 'table_permissions',
} as const;

export const SYSTEM_TABLE_NAMES: ReadonlySet<string> = new Set<string>(
  Object.values(SYSTEM_TABLES),
);
