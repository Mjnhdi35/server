import { z } from 'zod';
import { PERMISSION_NAMES } from './roles.constants.js';

export const createRoleSchema = z.strictObject({
  name: z.string().regex(/^[a-z][a-z0-9-]{1,63}$/, {
    message: 'Role names are 2 to 64 lowercase letters, digits or hyphens',
  }),
});

export const setRolePermissionsSchema = z.strictObject({
  permissions: z
    .array(z.enum(PERMISSION_NAMES))
    .transform((names) => [...new Set(names)]),
});

export type CreateRoleInput = z.infer<typeof createRoleSchema>;
export type SetRolePermissionsInput = z.infer<typeof setRolePermissionsSchema>;
