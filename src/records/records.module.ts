import { Module } from '@nestjs/common';
import { AccessModule } from '../access/access.module.js';
import { RegistryModule } from '../registry/registry.module.js';
import { SchemaModule } from '../schema/schema.module.js';
import { RecordsController } from './records.controller.js';
import { RecordsRepository } from './records.repository.js';
import { RecordsService } from './records.service.js';
import { ColumnRegistryWriter } from './writers/column-registry.writer.js';
import { RecordWriter } from './writers/record.writer.js';
import { RelationRegistryWriter } from './writers/relation-registry.writer.js';
import { RoleWriter } from './writers/role.writer.js';
import { TablePermissionWriter } from './writers/table-permission.writer.js';
import { TableRegistryWriter } from './writers/table-registry.writer.js';
import { UserRoleWriter } from './writers/user-role.writer.js';
import { UserWriter } from './writers/user.writer.js';

@Module({
  imports: [AccessModule, RegistryModule, SchemaModule],
  controllers: [RecordsController],
  providers: [
    RecordsRepository,
    RecordsService,
    RecordWriter,
    TableRegistryWriter,
    ColumnRegistryWriter,
    RelationRegistryWriter,
    UserWriter,
    RoleWriter,
    UserRoleWriter,
    TablePermissionWriter,
  ],
})
export class RecordsModule {}
