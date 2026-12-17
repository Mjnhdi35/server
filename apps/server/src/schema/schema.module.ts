import { Module } from '@nestjs/common';
import { RegistryModule } from '../registry/registry.module.js';
import { ColumnsService } from './columns.service.js';
import { RelationsService } from './relations.service.js';
import { TablesService } from './tables.service.js';

@Module({
  imports: [RegistryModule],
  providers: [TablesService, ColumnsService, RelationsService],
  exports: [TablesService, ColumnsService, RelationsService],
})
export class SchemaModule {}
