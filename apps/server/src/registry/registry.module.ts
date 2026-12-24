import {
  Module,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { Knex } from 'knex';
import { KNEX } from '../database/knex.js';
import { REDIS_CLIENT } from '../redis/redis.constants.js';
import { KnexModule } from '../database/knex.module.js';
import { RedisModule } from '../redis/redis.module.js';
import { ChangesetEngine } from './changeset-engine.js';
import { RegistryLock } from './registry-lock.js';
import { SchemaStore } from './schema-store.js';

@Module({
  imports: [KnexModule, RedisModule],
  providers: [
    {
      provide: SchemaStore,
      useFactory: (knex: Knex, redis: Redis) => new SchemaStore(knex, redis),
      inject: [KNEX, REDIS_CLIENT],
    },
    {
      provide: RegistryLock,
      useFactory: (redis: Redis) => new RegistryLock(redis),
      inject: [REDIS_CLIENT],
    },
    {
      provide: ChangesetEngine,
      useFactory: (knex: Knex, lock: RegistryLock, store: SchemaStore) =>
        new ChangesetEngine(knex, lock, store),
      inject: [KNEX, RegistryLock, SchemaStore],
    },
  ],
  exports: [KnexModule, SchemaStore, ChangesetEngine],
})
export class RegistryModule implements OnModuleInit, OnModuleDestroy {
  constructor(private readonly store: SchemaStore) {}

  async onModuleInit(): Promise<void> {
    await this.store.subscribe();
  }

  async onModuleDestroy(): Promise<void> {
    await this.store.close();
  }
}
