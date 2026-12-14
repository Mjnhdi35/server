import { Module } from '@nestjs/common';
import { RedisModule } from '../redis/redis.module.js';
import { RegistryChangesetEngine } from './changeset-engine.js';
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
  ],
  exports: [RegistryRepository, RegistryChangesetEngine, RegistryLock],
})
export class RegistryModule {}
