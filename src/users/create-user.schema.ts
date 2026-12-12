import { z } from 'zod';

export const createUserSchema = z.strictObject({
  email: z.string().trim().toLowerCase().pipe(z.email().max(255)),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
