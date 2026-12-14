import { Module } from '@nestjs/common';
import { RegistryModule } from '../registry/registry.module.js';
import { SchemaController } from './schema.controller.js';
import { SchemaService } from './schema.service.js';

@Module({
  imports: [RegistryModule],
  controllers: [SchemaController],
  providers: [SchemaService],
  exports: [SchemaService],
})
export class SchemaModule {}
