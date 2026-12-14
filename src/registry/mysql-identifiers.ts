import { createHash } from 'node:crypto';

const MAX_IDENTIFIER_LENGTH = 64;

export function quoteIdentifier(identifier: string): string {
  return `\`${identifier}\``;
}

export function objectName(prefix: string, parts: readonly string[]): string {
  const fullName = [prefix, ...parts].join('_');
  if (fullName.length <= MAX_IDENTIFIER_LENGTH) return fullName;
  const digest = createHash('sha256')
    .update(fullName)
    .digest('hex')
    .slice(0, 16);
  return `${prefix}_${digest}`;
}
