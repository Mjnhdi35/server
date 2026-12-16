import { COLUMN_TYPES } from './column-type.js';

describe('COLUMN_TYPES', () => {
  it('accepts a string only up to the length of its MySQL column', () => {
    expect(COLUMN_TYPES.string.input.safeParse('a'.repeat(255)).success).toBe(
      true,
    );
    expect(COLUMN_TYPES.string.input.safeParse('a'.repeat(256)).success).toBe(
      false,
    );
    expect(COLUMN_TYPES.text.input.safeParse('a'.repeat(256)).success).toBe(
      true,
    );
  });

  it('reads a stored value back as its logical value', () => {
    expect(COLUMN_TYPES.boolean.read(1)).toBe(true);
    expect(COLUMN_TYPES.bigint.read(7)).toBe('7');
    expect(COLUMN_TYPES.integer.read('many')).toBeUndefined();
  });

  it('turns query text into a candidate value that the input schema then checks', () => {
    const parse = (type: 'integer' | 'boolean', text: string) =>
      COLUMN_TYPES[type].input.safeParse(COLUMN_TYPES[type].fromText(text))
        .success;

    expect(parse('integer', '-12')).toBe(true);
    expect(parse('integer', '3000000000')).toBe(false);
    expect(parse('integer', '')).toBe(false);
    expect(parse('boolean', 'true')).toBe(true);
    expect(parse('boolean', '1')).toBe(false);
  });
});

describe('uuid and datetime columns', () => {
  const uuid = '01936f5e-8a3b-7c4d-9e5f-0a1b2c3d4e5f';

  it('stores a uuid as 16 bytes and reads it back as text', () => {
    const stored = COLUMN_TYPES.uuid.write(uuid);

    expect(Buffer.isBuffer(stored) && stored.length).toBe(16);
    expect(COLUMN_TYPES.uuid.read(stored)).toBe(uuid);
  });

  it('accepts only a canonical uuid as input', () => {
    expect(COLUMN_TYPES.uuid.input.safeParse(uuid).success).toBe(true);
    expect(COLUMN_TYPES.uuid.input.safeParse('not-a-uuid').success).toBe(false);
  });

  it('stores a datetime as a Date and reads it back as an ISO string in UTC', () => {
    const text = '2026-12-16T08:30:00.123Z';

    const stored = COLUMN_TYPES.datetime.write(text);

    expect(stored).toEqual(new Date(text));
    expect(COLUMN_TYPES.datetime.read(stored)).toBe(text);
  });

  it('accepts only an ISO 8601 datetime with a time zone as input', () => {
    expect(
      COLUMN_TYPES.datetime.input.safeParse('2026-12-16T08:30:00Z').success,
    ).toBe(true);
    expect(COLUMN_TYPES.datetime.input.safeParse('16/12/2026').success).toBe(
      false,
    );
  });

  it('writes the other types unchanged', () => {
    expect(COLUMN_TYPES.bigint.write('42')).toBe('42');
    expect(COLUMN_TYPES.boolean.write(true)).toBe(true);
  });
});
