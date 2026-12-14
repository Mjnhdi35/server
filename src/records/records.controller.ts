import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { HasPermission } from '../roles/has-permission.policy.js';
import { RecordsService } from './records.service.js';

@Controller('records/:table')
export class RecordsController {
  constructor(private readonly records: RecordsService) {}

  @Can(HasPermission, 'has', () => ['records:read'])
  @Get()
  list(@Param('table') table: string, @Query() query: unknown) {
    return this.records.list(table, query);
  }

  @Can(HasPermission, 'has', () => ['records:read'])
  @Get(':id')
  get(@Param('table') table: string, @Param('id') id: string) {
    return this.records.get(table, id);
  }

  @Can(HasPermission, 'has', () => ['records:write'])
  @Post()
  create(@Param('table') table: string, @Body() body: unknown) {
    return this.records.create(table, body);
  }

  @Can(HasPermission, 'has', () => ['records:write'])
  @Patch(':id')
  update(
    @Param('table') table: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.records.update(table, id, body);
  }

  @Can(HasPermission, 'has', () => ['records:write'])
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('table') table: string, @Param('id') id: string) {
    return this.records.remove(table, id);
  }
}
