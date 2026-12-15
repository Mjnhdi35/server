import {
  Body,
  Controller,
  Delete,
  ExecutionContext,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import type { Request } from 'express';
import { HasPermission } from '../roles/has-permission.policy.js';
import { recordsPermission } from './records-permission.js';
import { RecordsService } from './records.service.js';
import { WithMeta } from '../common/responses/api-response.js';

const canRead = (context: ExecutionContext) =>
  [recordsPermission(tableIn(context), 'read')] as const;
const canWrite = (context: ExecutionContext) =>
  [recordsPermission(tableIn(context), 'write')] as const;

function tableIn(context: ExecutionContext): string {
  return context.switchToHttp().getRequest<Request<{ table: string }>>().params
    .table;
}

@Controller('api/:table')
export class RecordsController {
  constructor(private readonly records: RecordsService) {}

  @Can(HasPermission, 'has', canRead)
  @Get()
  async list(@Param('table') table: string, @Query() query: unknown) {
    const { items, nextCursor } = await this.records.list(table, query);
    return new WithMeta(items, { nextCursor });
  }

  @Can(HasPermission, 'has', canRead)
  @Get(':id')
  get(
    @Param('table') table: string,
    @Param('id') id: string,
    @Query() query: unknown,
  ) {
    return this.records.get(table, id, query);
  }

  @Can(HasPermission, 'has', canWrite)
  @Post()
  create(@Param('table') table: string, @Body() body: unknown) {
    return this.records.create(table, body);
  }

  @Can(HasPermission, 'has', canWrite)
  @Patch(':id')
  update(
    @Param('table') table: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.records.update(table, id, body);
  }

  @Can(HasPermission, 'has', canWrite)
  @Delete(':id')
  remove(
    @Param('table') table: string,
    @Param('id') id: string,
    @Query('confirm') confirm: string | undefined,
  ) {
    return this.records.remove(table, id, confirm);
  }
}
