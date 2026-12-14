import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { z } from 'zod';
import { REDIS_CLIENT } from '../redis/redis.constants.js';
import type { RegisteredTable } from './table-definition.js';

export const TABLES_CHANGED_CHANNEL = 'registry:tables-changed';

export type RegistryCacheSubscriber = {
  on(
    event: 'message',
    listener: (channel: string, message: string) => void,
  ): unknown;
  subscribe(channel: string): Promise<unknown>;
  quit(): Promise<unknown>;
};

export type RegistryCacheRedis = {
  publish(channel: string, message: string): Promise<number>;
  duplicate(): RegistryCacheSubscriber;
};

const changedTablesSchema = z.array(z.string());

@Injectable()
export class RegistryCache implements OnModuleInit, OnModuleDestroy {
  private readonly tables = new Map<string, RegisteredTable>();
  private subscriber: RegistryCacheSubscriber | undefined;
  private readonly logger = new Logger(RegistryCache.name);

  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: RegistryCacheRedis,
  ) {}

  async getTable(
    name: string,
    load: () => Promise<RegisteredTable | null>,
  ): Promise<RegisteredTable | null> {
    const cached = this.tables.get(name);
    if (cached !== undefined) {
      return cached;
    }
    const loaded = await load();
    if (loaded !== null) {
      this.tables.set(name, loaded);
    }
    return loaded;
  }

  async invalidate(names: readonly string[]): Promise<void> {
    this.dropLocal(names);
    await this.redis.publish(TABLES_CHANGED_CHANNEL, JSON.stringify(names));
  }

  async onModuleInit(): Promise<void> {
    const subscriber = this.redis.duplicate();
    this.subscriber = subscriber;
    subscriber.on('message', (channel: string, message: string) => {
      if (channel !== TABLES_CHANGED_CHANNEL) {
        return;
      }
      const parsed = changedTablesSchema.safeParse(parseJson(message));
      if (!parsed.success) {
        this.logger.warn('Ignoring an unreadable registry change message');
        return;
      }
      this.dropLocal(parsed.data);
    });
    await subscriber.subscribe(TABLES_CHANGED_CHANNEL);
  }

  async onModuleDestroy(): Promise<void> {
    await this.subscriber?.quit();
  }

  private dropLocal(names: readonly string[]): void {
    for (const name of names) {
      this.tables.delete(name);
    }
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
