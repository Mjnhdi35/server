import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { tableRequest, TablePolicy } from '../access/table.policy.js';
import { WithMeta } from '../common/responses/api-response.js';
import { RecordsService } from './records.service.js';
import type { AuthUser } from '../users/users.repository.js';

@Controller('api/:table')
@Can(TablePolicy, 'can', tableRequest)
export class RecordsController {
  constructor(private readonly records: RecordsService) {}

  @Get()
  async list(@Param('table') table: string, @Query() query: unknown) {
    const { items, nextCursor } = await this.records.list(table, query);
    return new WithMeta(items, { nextCursor });
  }

  @Get(':id')
  get(
    @Param('table') table: string,
    @Param('id') id: string,
    @Query() query: unknown,
  ) {
    return this.records.get(table, id, query);
  }

  @Post()
  create(
    @Param('table') table: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthUser,
  ) {
    return this.records.create(table, body, user.id);
  }

  @Patch(':id')
  update(
    @Param('table') table: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.records.update(table, id, body);
  }

  @Delete(':id')
  remove(@Param('table') table: string, @Param('id') id: string) {
    return this.records.remove(table, id);
  }
}
