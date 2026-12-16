import { Injectable } from '@nestjs/common';
import { RelationsService } from '../../schema/relations.service.js';
import {
  createRelationInputSchema,
  updateRelationInputSchema,
} from '../../schema/schema.input.js';
import { parseBody } from '../record-input.js';
import type { TableWriter } from './table-writer.js';

/** A row of relation_registry describes a foreign key; only its alias can change in place. */
@Injectable()
export class RelationRegistryWriter implements TableWriter {
  constructor(private readonly relations: RelationsService) {}

  create(_tableName: string, body: unknown): Promise<string> {
    return this.relations.create(parseBody(createRelationInputSchema, body));
  }

  async update(_tableName: string, id: string, body: unknown): Promise<void> {
    const { one_alias } = parseBody(updateRelationInputSchema, body);
    await this.relations.setAlias(id, one_alias);
  }

  remove(_tableName: string, id: string): Promise<void> {
    return this.relations.remove(id);
  }
}
