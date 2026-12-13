import { mysqlColumnTypeFor } from './mysql-column-type.js';

describe('mysqlColumnTypeFor', () => {
  it('maps a string column to varchar(255)', () => {
    expect(mysqlColumnTypeFor('string')).toBe('varchar(255)');
  });

  it('maps an integer column to int', () => {
    expect(mysqlColumnTypeFor('integer')).toBe('int');
  });

  it('maps a boolean column to tinyint(1)', () => {
    expect(mysqlColumnTypeFor('boolean')).toBe('tinyint(1)');
  });
});
