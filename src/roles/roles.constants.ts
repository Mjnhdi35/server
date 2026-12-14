export const DEFAULT_ROLE_NAME = 'member';

export const PERMISSION_NAMES = [
  'users:read',
  'users:write',
  'roles:manage',
  'schema:read',
  'schema:write',
  'records:read',
  'records:write',
] as const;

export type PermissionName = (typeof PERMISSION_NAMES)[number];

export function toPermissionName(name: string): PermissionName | undefined {
  return PERMISSION_NAMES.find((known) => known === name);
}
