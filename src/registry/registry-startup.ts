import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import {
  RegistryChangesetEngine,
  type RecoveredChangeset,
} from './changeset-engine.js';
import { REGISTRY_CHANGESET_LOCK, RegistryLock } from './registry-lock.js';
import { RegistryRepository } from './registry.repository.js';

export type StartupRecovery =
  | { readonly status: 'not-initialized' }
  | { readonly status: 'busy' }
  | { readonly status: 'recovered'; readonly changesets: RecoveredChangeset[] };

@Injectable()
export class RegistryStartup implements OnApplicationBootstrap {
  private readonly logger = new Logger(RegistryStartup.name);

  constructor(
    @Inject(RegistryLock)
    private readonly lock: Pick<RegistryLock, 'runExclusive'>,
    @Inject(RegistryRepository)
    private readonly repository: Pick<RegistryRepository, 'isInitialized'>,
    @Inject(RegistryChangesetEngine)
    private readonly engine: Pick<RegistryChangesetEngine, 'recoverPending'>,
  ) {}

  async recover(): Promise<StartupRecovery> {
    if (!(await this.repository.isInitialized())) {
      return { status: 'not-initialized' };
    }
    const outcome = await this.lock.runExclusive(
      REGISTRY_CHANGESET_LOCK.key,
      REGISTRY_CHANGESET_LOCK.ttlMs,
      () => this.engine.recoverPending(),
    );
    if (outcome.status === 'busy') {
      return { status: 'busy' };
    }
    return { status: 'recovered', changesets: outcome.value };
  }

  async onApplicationBootstrap(): Promise<void> {
    const recovery = await this.recover();
    if (recovery.status === 'not-initialized') {
      this.logger.log('Registry tables not found; skipping changeset recovery');
      return;
    }
    if (recovery.status === 'busy') {
      this.logger.log('Another instance is recovering changesets; skipping');
      return;
    }
    for (const changeset of recovery.changesets) {
      if (changeset.status === 'failed') {
        this.logger.error(
          `Changeset ${changeset.name} failed during recovery: ${changeset.message}`,
        );
      } else {
        this.logger.log(`Changeset ${changeset.name} recovered and applied`);
      }
    }
  }
}
