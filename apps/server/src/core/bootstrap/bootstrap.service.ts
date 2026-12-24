import type { Knex } from 'knex';
import { uuidToBinary } from '../../database/schema-columns.js';
import {
  REGISTRY_CHANGESET_LOCK,
  type RegistryLock,
} from '../../registry/registry-lock.js';
import { SYSTEM_TABLES } from '../../registry/system-tables.js';
import type { BootstrapModel } from './models.js';
import type { RegistryWriter } from './registry-writer.js';
import type { TableBuilder } from './table-builder.js';

/**
 * Initializes a database from the bootstrap document: physical tables, then the registry rows that
 * describe them, then the first roles. Running it again adds only what is missing.
 */
export class BootstrapService {
  constructor(
    private readonly knex: Knex,
    private readonly lock: RegistryLock,
    private readonly document: BootstrapModel,
    private readonly tableBuilder: TableBuilder,
    private readonly registryWriter: RegistryWriter,
  ) {}

  /** Returns how many registry operations ran. */
  async run(): Promise<number> {
    const outcome = await this.lock.runExclusive(
      REGISTRY_CHANGESET_LOCK.key,
      REGISTRY_CHANGESET_LOCK.ttlMs,
      async () => {
        await this.tableBuilder.createMissing(this.document);
        const operations = await this.registryWriter.write(this.document);
        await this.seedRoles();
        return operations;
      },
    );
    if (outcome.status === 'busy') {
      throw new Error('Another schema change is running; retry later');
    }
    return outcome.value;
  }

  private async seedRoles(): Promise<void> {
    for (const role of this.document.roles) {
      await this.knex(SYSTEM_TABLES.roles)
        .insert({
          id: uuidToBinary(role.id),
          name: role.name,
          is_admin: role.isAdmin,
        })
        .onConflict()
        .ignore();
    }
  }
}
