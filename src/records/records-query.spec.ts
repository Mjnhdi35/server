import { parseListQuery } from './records-query.js';

describe('parseListQuery', () => {
  it('reads a nested filter object into one column and value', () => {
    const result = parseListQuery({
      limit: '5',
      filter: { published: 'true' },
    });

    expect(result).toEqual({
      ok: true,
      value: { limit: '5', after: undefined, filter: { published: 'true' } },
    });
  });

  it('rejects a query key the list does not support instead of ignoring it', () => {
    const result = parseListQuery({ sort: 'title' });

    expect(result.ok).toBe(false);
  });

  it('rejects a flat filter key, which means the query parser did not nest it', () => {
    const result = parseListQuery({ 'filter[published]': 'true' });

    expect(result.ok).toBe(false);
  });
});
