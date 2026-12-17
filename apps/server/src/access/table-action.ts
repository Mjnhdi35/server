export const TABLE_ACTIONS = ['read', 'create', 'update', 'delete'] as const;

export type TableAction = (typeof TABLE_ACTIONS)[number];

/** What a user may do: everything when one of their roles is an admin role, else the pairs. */
export type Access = {
  readonly isAdmin: boolean;
  /** `table:action` pairs. */
  readonly grants: readonly string[];
};

export const grantOf = (table: string, action: TableAction): string =>
  `${table}:${action}`;

export function allows(
  access: Access,
  table: string,
  action: TableAction,
): boolean {
  return access.isAdmin || access.grants.includes(grantOf(table, action));
}
