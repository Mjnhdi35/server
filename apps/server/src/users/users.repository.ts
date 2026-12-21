import { randomUUIDv7 } from 'node:crypto';
import { ConflictException, Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { z } from '@monorepo/validation';
import { KNEX } from '../database/knex.js';
import { isMysqlDuplicateEntry } from '../database/mysql-errors.js';
import { uuidToBinary } from '../database/schema-columns.js';
import { uuidText } from '../registry/column-type.js';
import { SYSTEM_TABLES } from '../registry/system-tables.js';

/** The role that sign-up gives (ADR-0008, point 1). */
const DEFAULT_ROLE_NAME = 'member';

export type AuthUser = {
  readonly id: string;
  readonly email: string;
  readonly createdAt: Date;
};

export type CredentialRecord = {
  readonly id: string;
  readonly passwordHash: string | null;
};

const idSchema = z.instanceof(Buffer).transform(uuidText);

const userRowSchema = z
  .object({ id: idSchema, email: z.string(), created_at: z.date() })
  .transform(({ id, email, created_at }) => ({
    id,
    email,
    createdAt: created_at,
  }));

const credentialRowSchema = z
  .object({ id: idSchema, password_hash: z.string().nullable() })
  .transform(({ id, password_hash }) => ({ id, passwordHash: password_hash }));

/** The users that may sign in: a user whose `deleted_at` is set is ignored (ADR-0008, point 19). */
@Injectable()
export class UsersRepository {
  constructor(@Inject(KNEX) private readonly knex: Knex) {}

  async findActiveById(id: string): Promise<AuthUser | null> {
    if (!z.uuid().safeParse(id).success) {
      return null;
    }
    const row: unknown = await this.active()
      .where({ id: uuidToBinary(id) })
      .first('id', 'email', 'created_at');
    return row === undefined ? null : userRowSchema.parse(row);
  }

  async findCredentials(email: string): Promise<CredentialRecord | null> {
    const row: unknown = await this.active()
      .where({ email })
      .first('id', 'password_hash');
    return row === undefined ? null : credentialRowSchema.parse(row);
  }

  async register(input: {
    email: string;
    passwordHash: string;
  }): Promise<AuthUser> {
    const id = randomUUIDv7();
    try {
      await this.knex.transaction(async (trx) => {
        await trx(SYSTEM_TABLES.users).insert({
          id: uuidToBinary(id),
          email: input.email,
          password_hash: input.passwordHash,
        });
        const role = z
          .object({ id: z.instanceof(Buffer) })
          .parse(
            await trx(SYSTEM_TABLES.roles)
              .where({ name: DEFAULT_ROLE_NAME })
              .first('id'),
          );
        await trx(SYSTEM_TABLES.userRoles).insert({
          user_id: uuidToBinary(id),
          role_id: role.id,
        });
      });
    } catch (error) {
      if (isMysqlDuplicateEntry(error)) {
        throw new ConflictException('Email already registered');
      }
      throw error;
    }
    const user = await this.findActiveById(id);
    if (user === null) {
      throw new Error(`User ${id} was not found after it was registered`);
    }
    return user;
  }

  private active(): Knex.QueryBuilder {
    return this.knex(SYSTEM_TABLES.users).whereNull('deleted_at');
  }
}
