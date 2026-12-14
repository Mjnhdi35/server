import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import type { Response } from 'express';
import { HasPermission } from '../roles/has-permission.policy.js';
import {
  createTableInputSchema,
  dryRunQuerySchema,
  userColumnInputSchema,
  type CreateTableInput,
  type UserColumnInput,
} from './schema.input.js';
import { SchemaService, type SchemaChange } from './schema.service.js';

@Controller('schema/tables')
export class SchemaController {
  constructor(private readonly schema: SchemaService) {}

  @Can(HasPermission, 'has', () => ['schema:read'])
  @Get()
  listTables() {
    return this.schema.listTables();
  }

  @Can(HasPermission, 'has', () => ['schema:read'])
  @Get(':name')
  getTable(@Param('name') name: string) {
    return this.schema.getTable(name);
  }

  @Can(HasPermission, 'has', () => ['schema:write'])
  @Post()
  async createTable(
    @Body({ schema: createTableInputSchema }) body: CreateTableInput,
    @Query('dryRun') dryRun: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SchemaChange | undefined> {
    const options = dryRunQuerySchema.parse({ dryRun });
    const change = await this.schema.createTable(body, options);
    return respond(change, response);
  }

  @Can(HasPermission, 'has', () => ['schema:write'])
  @Post(':name/columns')
  async addColumn(
    @Param('name') name: string,
    @Body({ schema: userColumnInputSchema }) body: UserColumnInput,
    @Query('dryRun') dryRun: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SchemaChange | undefined> {
    const options = dryRunQuerySchema.parse({ dryRun });
    const change = await this.schema.addColumn(name, body, options);
    return respond(change, response);
  }
}

function respond(change: SchemaChange, response: Response): SchemaChange {
  response.status(
    change.status === 'preview' ? HttpStatus.OK : HttpStatus.CREATED,
  );
  return change;
}
