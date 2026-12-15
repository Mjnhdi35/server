import { encodeOperations } from '../../src/registry/changeset-operation-codec.js';
import type { ChangesetOperation } from '../../src/registry/changeset-operation.js';
import { ddlStatementsFor } from '../../src/registry/table-ddl.js';
import { ID_COLUMN } from '../../src/schema/planned-column.js';
import {
  connectRegistry,
  disconnect,
  resetRegistry,
  type RegistryTestContext,
} from './support/registry-database.js';

const createOrders: ChangesetOperation = {
  kind: 'createTable',
  table: {
    name: 'orders',
    description: null,
    isSystem: false,
    columns: [ID_COLUMN],
  },
};

describe('recovery of a schema change that stopped halfway (integration)', () => {
  let context: RegistryTestContext;

  beforeAll(async () => {
    context = await connectRegistry();
  });

  afterAll(async () => {
    await disconnect(context);
  });

  beforeEach(async () => {
    await resetRegistry(context);
    const { knex } = context;
    for (const { sql } of ddlStatementsFor(knex, createOrders)) {
      await knex.raw(sql);
    }
  });

  const logPending = (ddlDone: number) =>
    context.knex('changeset_log').insert({
      name: 'orders-change',
      status: 'pending',
      operations: encodeOperations([createOrders]),
      ddl_done: ddlDone,
    });

  it('registers a table that was created just before the stop', async () => {
    await logPending(1);

    expect(await context.engine.recoverPending()).toEqual([
      { name: 'orders-change', status: 'applied' },
    ]);
    expect((await context.store.get()).has('orders')).toBe(true);
  });

  it('marks the change failed when it cannot tell that the statement already ran', async () => {
    await logPending(0);

    expect(await context.engine.recoverPending()).toEqual([
      {
        name: 'orders-change',
        status: 'failed',
        message: expect.stringMatching(/already exists/),
      },
    ]);
    expect(
      await context.knex('changeset_log').first('status', 'error_message'),
    ).toEqual({
      status: 'failed',
      error_message: expect.stringMatching(/already exists/),
    });
  });
});
