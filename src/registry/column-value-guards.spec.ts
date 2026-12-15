import {
  isBigintValue,
  isBooleanValue,
  isIntegerValue,
  isStringValue,
  isValueOfColumnType,
} from './column-value-guards.js';

describe('column value guards', () => {
  it('accepts only 32-bit signed integers as integer values', () => {
    expect(isIntegerValue(-2147483648)).toBe(true);
    expect(isIntegerValue(2147483647)).toBe(true);
    expect(isIntegerValue(2147483648)).toBe(false);
    expect(isIntegerValue(1.5)).toBe(false);
    expect(isIntegerValue('1')).toBe(false);
  });

  it('accepts decimal strings up to the unsigned 64-bit maximum as bigint values', () => {
    expect(isBigintValue('0')).toBe(true);
    expect(isBigintValue('18446744073709551615')).toBe(true);
    expect(isBigintValue('18446744073709551616')).toBe(false);
    expect(isBigintValue('-1')).toBe(false);
    expect(isBigintValue('12a')).toBe(false);
    expect(isBigintValue(12)).toBe(false);
  });

  it('accepts only booleans as boolean values', () => {
    expect(isBooleanValue(true)).toBe(true);
    expect(isBooleanValue(1)).toBe(false);
  });

  it('accepts only strings as string and text values', () => {
    expect(isStringValue('')).toBe(true);
    expect(isStringValue(null)).toBe(false);
  });

  it('checks a value against the logical type of its column', () => {
    expect(isValueOfColumnType('integer', 3)).toBe(true);
    expect(isValueOfColumnType('integer', '3')).toBe(false);
    expect(isValueOfColumnType('bigint', '3')).toBe(true);
    expect(isValueOfColumnType('boolean', false)).toBe(true);
    expect(isValueOfColumnType('text', 'note')).toBe(true);
  });
});
