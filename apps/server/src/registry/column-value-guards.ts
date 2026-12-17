import { COLUMN_TYPES, type LogicalColumnType } from './column-type.js';

export function isStringValue(value: unknown): value is string {
  return isValueOfColumnType('string', value);
}

export function isIntegerValue(value: unknown): value is number {
  return isValueOfColumnType('integer', value);
}

export function isBigintValue(value: unknown): value is string {
  return typeof value === 'string' && isValueOfColumnType('bigint', value);
}

export function isBooleanValue(value: unknown): value is boolean {
  return isValueOfColumnType('boolean', value);
}

export function isValueOfColumnType(
  type: LogicalColumnType,
  value: unknown,
): boolean {
  return COLUMN_TYPES[type].input.safeParse(value).success;
}
