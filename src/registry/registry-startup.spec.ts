import { RegistryLock } from './registry-lock.js';
import { RegistryStartup } from './registry-startup.js';

function startupWith(options: {
  lockOutcome: { status: 'ran'; value: unknown } | { status: 'busy' };
  initialized: boolean;
  recovered?: {
    name: string;
    status: 'applied' | 'failed';
    message?: string;
  }[];
}) {
  const redis = {
    set: vi
      .fn()
      .mockResolvedValue(options.lockOutcome.status === 'busy' ? null : 'OK'),
    eval: vi.fn().mockResolvedValue(1),
  };
  const lock = new RegistryLock(redis);
  const runExclusive = vi.spyOn(lock, 'runExclusive');
  const repository = {
    isInitialized: vi.fn().mockResolvedValue(options.initialized),
  };
  const engine = {
    recoverPending: vi.fn().mockResolvedValue(options.recovered ?? []),
  };
  const startup = new RegistryStartup(lock, repository, engine);
  return { startup, runExclusive, repository, engine };
}

describe('RegistryStartup', () => {
  it('recovers pending changesets under the registry lock when the registry exists', async () => {
    const { startup, runExclusive, engine } = startupWith({
      lockOutcome: { status: 'ran', value: undefined },
      initialized: true,
      recovered: [{ name: 'orders', status: 'applied' }],
    });

    const outcome = await startup.recover();

    expect(runExclusive).toHaveBeenCalledWith(
      'registry:changesets',
      60_000,
      expect.any(Function),
    );
    expect(engine.recoverPending).toHaveBeenCalledOnce();
    expect(outcome).toEqual({
      status: 'recovered',
      changesets: [{ name: 'orders', status: 'applied' }],
    });
  });

  it('does nothing when the registry tables do not exist yet', async () => {
    const { startup, engine } = startupWith({
      lockOutcome: { status: 'busy' },
      initialized: false,
    });

    expect(await startup.recover()).toEqual({ status: 'not-initialized' });
    expect(engine.recoverPending).not.toHaveBeenCalled();
  });

  it('reports busy and does not recover when another instance holds the lock', async () => {
    const { startup, engine } = startupWith({
      lockOutcome: { status: 'busy' },
      initialized: true,
    });

    expect(await startup.recover()).toEqual({ status: 'busy' });
    expect(engine.recoverPending).not.toHaveBeenCalled();
  });
});
