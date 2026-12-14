import type { LogicalColumnType } from './column-type.js';

const INT32_MIN = -2147483648;
const INT32_MAX = 2147483647;
const UINT64_MAX = 18446744073709551615n;
const DECIMAL_DIGITS = /^\d{1,20}$/;

export function isStringValue(value: unknown): value is string {
  return typeof value === 'string';
}

export function isIntegerValue(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= INT32_MIN &&
    value <= INT32_MAX
  );
}

export function isBigintValue(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    DECIMAL_DIGITS.test(value) &&
    BigInt(value) <= UINT64_MAX
  );
}

export function isBooleanValue(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

export function isValueOfColumnType(
  type: LogicalColumnType,
  value: unknown,
): boolean {
  switch (type) {
    case 'string':
    case 'text':
      return isStringValue(value);
    case 'integer':
      return isIntegerValue(value);
    case 'bigint':
      return isBigintValue(value);
    case 'boolean':
      return isBooleanValue(value);
    default: {
      const unreachable: never = type;
      throw new Error(`Unknown logical column type: ${String(unreachable)}`);
    }
  }
}
