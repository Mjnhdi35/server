import type { ValueTransformer } from 'typeorm';

const UUID_PATTERN =
  /^([0-9a-f]{8})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{12})$/i;

export const uuidBinaryTransformer: ValueTransformer = {
  to: (uuid: string): Buffer => {
    const match = UUID_PATTERN.exec(uuid);
    if (!match) {
      throw new Error(`Not a UUID: ${uuid}`);
    }
    return Buffer.from(match.slice(1).join(''), 'hex');
  },
  from: (value: Buffer | string): string => {
    if (typeof value === 'string') {
      return value;
    }
    const hex = value.toString('hex');
    return [
      hex.slice(0, 8),
      hex.slice(8, 12),
      hex.slice(12, 16),
      hex.slice(16, 20),
      hex.slice(20),
    ].join('-');
  },
};
