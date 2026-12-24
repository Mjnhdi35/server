import { z } from '@monorepo/validation';
import { VARCHAR_MAX_LENGTH } from '../../database/column-limits.js';

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(VARCHAR_MAX_LENGTH));
