import { Test } from '@nestjs/testing';
import { KNEX } from '../database/knex.js';
import { ChangesetEngine, type SchemaChange } from './changeset-engine.js';
import { RegistryLock } from './registry-lock.js';
import { SchemaStore } from './schema-store.js';

async function setup() {
  const insert = vi.fn().mockResolvedValue([1]);
  const update = vi.fn().mockResolvedValue(1);
  const lock = {
    runExclusive: async (
      _key: string,
      _ttl: number,
      work: () => Promise<unknown>,
    ) => ({ status: 'ran', value: await work() }),
  };
  const moduleRef = await Test.createTestingModule({
    providers: [
      ChangesetEngine,
      {
        provide: KNEX,
        useValue: vi.fn(() => ({ insert, where: () => ({ update }) })),
      },
      { provide: RegistryLock, useValue: lock },
      {
        provide: SchemaStore,
        useValue: { load: vi.fn(), invalidate: vi.fn() },
      },
    ],
  }).compile();
  return { engine: moduleRef.get(ChangesetEngine), insert, update };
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
    const { engine, insert, update } = await setup();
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
    const { engine, update } = await setup();
    const reverse = vi.fn().mockRejectedValue(new Error('cannot drop'));

    await expect(
      engine.changeSchema(() => Promise.resolve(failingChange(reverse))),
    ).rejects.toThrow('cannot describe');

    expect(update).not.toHaveBeenCalled();
  });
});
