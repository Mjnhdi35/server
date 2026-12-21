import { z } from '@monorepo/validation';
import { describeValue } from './describe-value.js';

class SecretHolder {
  readonly password = 'do-not-print';
}

describe('describeValue', () => {
  it('names a class instead of printing its source', () => {
    expect(describeValue(SecretHolder)).toEqual({ class: 'SecretHolder' });
  });

  it('keeps the source of an arrow function, which carries the decorator arguments', () => {
    const functionText: unknown = expect.stringContaining('schema:read');
    expect(describeValue(() => ['schema:read'])).toEqual({
      function: functionText,
    });
  });

  it('names an instance without reading its fields', () => {
    const described = describeValue({ holder: new SecretHolder() });

    expect(described).toEqual({ holder: { instanceOf: 'SecretHolder' } });
    expect(JSON.stringify(described)).not.toContain('do-not-print');
  });

  it('turns a Zod schema into JSON Schema', () => {
    const described = describeValue(z.strictObject({ name: z.string() }));

    expect(described).toMatchObject({
      jsonSchema: {
        type: 'object',
        properties: { name: { type: 'string' } },
        required: ['name'],
      },
    });
  });

  it('marks a circular reference instead of recursing forever', () => {
    const node: Record<string, unknown> = {};
    node['self'] = node;

    expect(describeValue(node)).toEqual({ self: { circular: true } });
  });

  it('hides the value of a value provider, which can be configuration', () => {
    expect(
      describeValue({ provide: 'API_KEY', useValue: 'do-not-print' }),
    ).toEqual({ provide: 'API_KEY', useValue: { hidden: 'string' } });
  });

  it('drops the random module id Nest adds, so two runs give the same output', () => {
    expect(
      describeValue({ [Symbol('K_MODULE_ID')]: 'f1', name: 'orders' }),
    ).toEqual({ name: 'orders' });
  });
});
