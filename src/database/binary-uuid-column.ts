import type { PrimaryColumnOptions } from 'typeorm';
import { uuidBinaryTransformer } from './uuid-binary.transformer.js';

export const binaryUuidColumn = {
  type: 'binary',
  length: 16,
  transformer: uuidBinaryTransformer,
} satisfies PrimaryColumnOptions;
