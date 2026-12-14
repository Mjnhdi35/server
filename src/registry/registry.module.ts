import { Module } from '@nestjs/common';
import { RedisModule } from '../redis/redis.module.js';
import { RegistryChangesetEngine } from './changeset-engine.js';
import { RegistryCache } from './registry-cache.js';
import { RegistryLock } from './registry-lock.js';
import { RegistryStartup } from './registry-startup.js';
import { RegistryRepository } from './registry.repository.js';

@Module({
  imports: [RedisModule],
  providers: [
    RegistryRepository,
    RegistryChangesetEngine,
    RegistryLock,
    RegistryStartup,
    RegistryCache,
  ],
  exports: [
    RegistryRepository,
    RegistryChangesetEngine,
    RegistryLock,
    RegistryCache,
  ],
})
export class RegistryModule {}
