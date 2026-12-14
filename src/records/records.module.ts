import { Module } from '@nestjs/common';
import { RegistryModule } from '../registry/registry.module.js';
import { SchemaModule } from '../schema/schema.module.js';
import { RecordsController } from './records.controller.js';
import { RecordsRepository } from './records.repository.js';
import { RecordsService } from './records.service.js';

@Module({
  imports: [RegistryModule, SchemaModule],
  controllers: [RecordsController],
  providers: [RecordsRepository, RecordsService],
})
export class RecordsModule {}
