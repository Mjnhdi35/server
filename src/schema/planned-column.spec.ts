import { idColumn } from './planned-column.js';

describe('idColumn', () => {
  it('makes a bigint key auto-increment and a uuid key not', () => {
    expect(idColumn('bigint')).toMatchObject({ isAutoIncrement: true });
    expect(idColumn('uuid')).toMatchObject({
      type: 'uuid',
      isAutoIncrement: false,
    });
  });
});
