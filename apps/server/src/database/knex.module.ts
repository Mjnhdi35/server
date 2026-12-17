import { Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import type { Knex } from 'knex';
import { envSchema } from '../config/env.schema.js';
import { createKnex, KNEX } from './knex.js';

@Module({
  providers: [
    {
      provide: KNEX,
      useFactory: (): Knex => createKnex(envSchema.parse(process.env)),
    },
  ],
  exports: [KNEX],
})
export class KnexModule implements OnApplicationShutdown {
  constructor(@Inject(KNEX) private readonly knex: Knex) {}

  async onApplicationShutdown(): Promise<void> {
    await this.knex.destroy();
  }
}
