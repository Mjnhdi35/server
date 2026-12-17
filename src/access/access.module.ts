import { Module } from '@nestjs/common';
import { KnexModule } from '../database/knex.module.js';
import { RedisModule } from '../redis/redis.module.js';
import { RegistryModule } from '../registry/registry.module.js';
import { AccessCache } from './access-cache.js';
import { AccessRepository } from './access.repository.js';
import { TableAccess } from './table-access.js';
import { TablePolicy } from './table.policy.js';

@Module({
  imports: [KnexModule, RedisModule, RegistryModule],
  providers: [AccessRepository, AccessCache, TableAccess, TablePolicy],
  exports: [TableAccess, TablePolicy],
})
export class AccessModule {}
