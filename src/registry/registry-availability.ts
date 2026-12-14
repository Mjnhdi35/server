import { BusinessError } from '../common/errors/business-error.js';
import type { RegistryRepository } from './registry.repository.js';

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
