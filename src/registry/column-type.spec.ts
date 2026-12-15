import { COLUMN_TYPES, LOGICAL_COLUMN_TYPES } from './column-type.js';

describe('COLUMN_TYPES', () => {
  it('maps every logical type to its MySQL type', () => {
    expect(
      LOGICAL_COLUMN_TYPES.map((type) => [type, COLUMN_TYPES[type].mysqlType]),
    ).toEqual([
      ['string', 'varchar(255)'],
      ['integer', 'int'],
      ['bigint', 'bigint unsigned'],
      ['boolean', 'tinyint(1)'],
      ['text', 'mediumtext'],
    ]);
  });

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
