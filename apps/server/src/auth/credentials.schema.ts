import { z } from '@monorepo/validation';
import { emailSchema } from '../users/email.schema.js';

export const passwordSchema = z.string().min(12).max(128);

export const signUpSchema = z.strictObject({
  email: emailSchema,
  password: passwordSchema,
});

export const signInSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

export type SignUpInput = z.infer<typeof signUpSchema>;
export type SignInInput = z.infer<typeof signInSchema>;
