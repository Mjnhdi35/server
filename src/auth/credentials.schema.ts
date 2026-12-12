import { z } from 'zod';
import { emailSchema } from '../users/email.schema.js';

export const signUpSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(12).max(128),
});

export const signInSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

export type SignUpInput = z.infer<typeof signUpSchema>;
export type SignInInput = z.infer<typeof signInSchema>;
