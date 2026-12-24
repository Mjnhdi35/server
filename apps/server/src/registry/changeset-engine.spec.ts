import { asFunction, asValue, createContainer } from 'awilix';
import type { Knex } from 'knex';
import { ChangesetEngine, type SchemaChange } from './changeset-engine.js';
import type { RegistryLock } from './registry-lock.js';
import type { SchemaStore } from './schema-store.js';

type Dependencies = {
  knex: Knex;
  lock: RegistryLock;
  store: SchemaStore;
};

function setup() {
  const insert = vi.fn().mockResolvedValue([1]);
  const update = vi.fn().mockResolvedValue(1);
  const lock = {
    runExclusive: async (
      _key: string,
      _ttl: number,
      work: () => Promise<unknown>,
    ) => ({ status: 'ran', value: await work() }),
  };
  const container = createContainer<{ engine: ChangesetEngine }>();
  container.register({
    knex: asValue(vi.fn(() => ({ insert, where: () => ({ update }) }))),
    lock: asValue(lock),
    store: asValue({ load: vi.fn(), invalidate: vi.fn() }),
    engine: asFunction(
      ({ knex, lock, store }: Dependencies) =>
        new ChangesetEngine(knex, lock, store),
    ),
  });
  return { engine: container.cradle.engine, insert, update };
}

function failingChange(reverse: SchemaChange['reverse']): SchemaChange {
  return {
    intent: { kind: 'createTable', tableName: 'books' },
    run: () => Promise.resolve(),
    describe: () => Promise.reject(new Error('cannot describe')),
    reverse,
  };
}

describe('ChangesetEngine.changeSchema', () => {
  it('logs the change as pending, reverses the DDL and marks it failed', async () => {
    const { engine, insert, update } = setup();
    const reverse = vi.fn().mockResolvedValue(undefined);

    await expect(
      engine.changeSchema(() => Promise.resolve(failingChange(reverse))),
    ).rejects.toThrow('cannot describe');

    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'pending' }),
    );
    expect(reverse).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledWith({ status: 'failed' });
  });

  it('leaves the changeset pending and reports the first error when the reversal fails', async () => {
    const { engine, update } = setup();
    const reverse = vi.fn().mockRejectedValue(new Error('cannot drop'));

    await expect(
      engine.changeSchema(() => Promise.resolve(failingChange(reverse))),
    ).rejects.toThrow('cannot describe');

    expect(update).not.toHaveBeenCalled();
  });
});
