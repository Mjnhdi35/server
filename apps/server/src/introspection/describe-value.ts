import { z } from '@monorepo/validation';

export type Described =
  | string
  | number
  | boolean
  | null
  | readonly Described[]
  | { readonly [key: string]: Described };

const RANDOM_MODULE_ID_KEY = 'Symbol(K_MODULE_ID)';

/**
 * Describes a metadata value as JSON. Instances are only named and provider values are
 * hidden, because they can hold connection options and secrets.
 */
export function describeValue(
  value: unknown,
  ancestors: readonly object[] = [],
): Described {
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return value;
    case 'number':
      return Number.isFinite(value) ? value : String(value);
    case 'bigint':
    case 'symbol':
      return String(value);
    case 'undefined':
      return null;
    case 'function':
      return isClass(value)
        ? { class: value.name }
        : { function: value.toString() };
    case 'object':
      return value === null ? null : describeObject(value, ancestors);
  }
}

function describeObject(
  value: object,
  ancestors: readonly object[],
): Described {
  if (ancestors.includes(value)) {
    return { circular: true };
  }
  if (value instanceof z.ZodType) {
    return { jsonSchema: describeJson(toJsonSchema(value)) };
  }
  const path = [...ancestors, value];
  if (Array.isArray(value)) {
    return value.map((item: unknown) => describeValue(item, path));
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    return { instanceOf: value.constructor.name };
  }
  return Object.fromEntries(
    Reflect.ownKeys(value)
      .filter((key) => String(key) !== RANDOM_MODULE_ID_KEY)
      .map((key) => {
        const property: unknown = Reflect.get(value, key);
        return [
          String(key),
          key === 'useValue'
            ? { hidden: typeof property }
            : describeValue(property, path),
        ];
      }),
  );
}

function toJsonSchema(schema: z.ZodType): unknown {
  return z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' });
}

function describeJson(json: unknown): Described {
  return describeValue(JSON.parse(JSON.stringify(json)));
}

function isClass(value: Function): boolean {
  const source = Function.prototype.toString.call(value);
  return source.startsWith('class') || source.includes('[native code]');
}
