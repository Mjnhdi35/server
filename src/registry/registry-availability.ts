import { BusinessError } from '../common/errors/business-error.js';
import type { RegistryRepository } from './registry.repository.js';
import type { RegisteredTable } from './table-definition.js';

export async function assertRegistryInitialized(
  repository: Pick<RegistryRepository, 'isInitialized'>,
): Promise<void> {
  if (!(await repository.isInitialized())) {
    throw new BusinessError(
      'REGISTRY_NOT_INITIALIZED',
      'The table registry is not initialized',
      503,
    );
  }
}

// The registry describes the physical tables. A direct write to its rows would make the two
// disagree, and changeset_log holds the SQL history.
export function assertUserTable(table: RegisteredTable): void {
  if (table.isSystem) {
    throw new BusinessError(
      'SYSTEM_TABLE',
      `${table.name} is a system table; use the schema API`,
      403,
    );
  }
}
