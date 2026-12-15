import { Module } from '@nestjs/common';
import { KnexModule } from '../database/knex.module.js';
import { RedisModule } from '../redis/redis.module.js';
import { ChangesetEngine } from './changeset-engine.js';
import { RegistryLock } from './registry-lock.js';
import { RegistryStartup } from './registry-startup.js';
import { SchemaStore } from './schema-store.js';

@Module({
  imports: [KnexModule, RedisModule],
  providers: [SchemaStore, ChangesetEngine, RegistryLock, RegistryStartup],
  exports: [KnexModule, SchemaStore, ChangesetEngine],
})
export class RegistryModule {}
