import { z } from 'zod';
import { emailSchema } from './email.schema.js';

export const createUserSchema = z.strictObject({
  email: emailSchema,
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
