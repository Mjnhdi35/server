import { randomUUID } from 'node:crypto';
import { bootstrapDocumentSchema } from './bootstrap-document.schema.js';
import systemTables from './bootstrap/system-tables.json' with { type: 'json' };
import type { RegistryChangesetEngine } from './changeset-engine.js';
import { planChangeset } from './plan-changeset.js';
import type { RegistryRepository } from './registry.repository.js';

export type BootstrapResult =
  | { readonly status: 'applied'; readonly operationCount: number }
  | { readonly status: 'up-to-date' };

export async function bootstrapRegistry(
  repository: RegistryRepository,
  engine: RegistryChangesetEngine,
): Promise<BootstrapResult> {
  const isInitialized = await repository.isInitialized();
  const plan = planChangeset(
    bootstrapDocumentSchema.parse(systemTables),
    isInitialized ? await repository.loadTables() : [],
  );
  if (plan.status === 'rejected') {
    throw new Error(
      `The system tables cannot be changed to match the bootstrap: ${JSON.stringify(plan.errors)}`,
    );
  }
  if (plan.operations.length === 0) {
    return { status: 'up-to-date' };
  }
  // The first run creates changeset_log itself, so it cannot be recorded there.
  await engine.apply(`bootstrap:${randomUUID()}`, plan.operations, {
    logged: isInitialized,
  });
  return { status: 'applied', operationCount: plan.operations.length };
}
