import { Module } from '@nestjs/common';
import { KnexModule } from '../database/knex.module.js';
import { UsersRepository } from './users.repository.js';

@Module({
  imports: [KnexModule],
  providers: [UsersRepository],
  exports: [UsersRepository],
})
export class UsersModule {}
