import { z } from '@monorepo/validation';

export const refreshTokenBodySchema = z.strictObject({
  refreshToken: z.string().min(1).max(1024),
});

export type RefreshTokenBody = z.infer<typeof refreshTokenBodySchema>;
