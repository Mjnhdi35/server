import { uuidBinaryTransformer } from './uuid-binary.transformer.js';

const UUID = '0190f0a0-1b2c-7d3e-8f40-5a6b7c8d9e0f';

describe('uuidBinaryTransformer', () => {
  it('stores a UUID as its 16 raw bytes in time order', () => {
    const bytes = uuidBinaryTransformer.to(UUID);

    expect(bytes).toHaveLength(16);
    expect(bytes.toString('hex')).toBe('0190f0a01b2c7d3e8f405a6b7c8d9e0f');
  });

  it('reads 16 bytes back as the canonical dashed UUID', () => {
    const bytes = Buffer.from('0190f0a01b2c7d3e8f405a6b7c8d9e0f', 'hex');

    expect(uuidBinaryTransformer.from(bytes)).toBe(UUID);
  });

  it('keeps a UUID string unchanged when TypeORM hands back the value it was given', () => {
    expect(uuidBinaryTransformer.from(UUID)).toBe(UUID);
  });

  it('rejects a value that is not a UUID instead of writing a truncated key', () => {
    expect(() => uuidBinaryTransformer.to('not-a-uuid')).toThrow('Not a UUID');
  });
});
