import { Inject, Injectable } from '@nestjs/common';
import {
  AuthenticationStorage,
  type RefreshTokenRecord,
  type RefreshTokenStore,
} from '@nestjs/authentication';
import type { Redis } from 'ioredis';
import { z } from '@monorepo/validation';
import { REDIS_CLIENT } from '../redis/redis.constants.js';
import { REFRESH_FAMILY_MAX_LIFETIME_MS } from './auth.constants.js';

const FAMILY_REVOKED_PREFIX = 'refresh-family-revoked:';

const MARK_USED_SCRIPT = `
if redis.call('EXISTS', KEYS[1]) == 0 then return 0 end
if redis.call('HEXISTS', KEYS[1], 'usedAt') == 1 then return 0 end
redis.call('HSET', KEYS[1], 'usedAt', ARGV[1])
return 1
`;

const REVOKE_USER_FAMILIES_SCRIPT = `
local familyIds = redis.call('SMEMBERS', KEYS[1])
for _, familyId in ipairs(familyIds) do
  redis.call('SET', ARGV[2] .. familyId, '1', 'PX', ARGV[1])
end
redis.call('DEL', KEYS[1])
return #familyIds
`;

const claimsJsonSchema = z
  .string()
  .transform((text): unknown => {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  })
  .pipe(z.record(z.string(), z.unknown()));

const storedRecordSchema = z.object({
  familyId: z.string().min(1),
  userId: z.string().min(1),
  createdAt: z.coerce.number().int(),
  expiresAt: z.coerce.number().int(),
  familyExpiresAt: z.coerce.number().int(),
  usedAt: z.coerce.number().int().optional(),
  claims: claimsJsonSchema.optional(),
});

type StoredRecord = z.infer<typeof storedRecordSchema>;

const tokenKey = (id: string): string => `refresh-token:${id}`;
const userFamiliesKey = (userId: string): string =>
  `user-refresh-families:${userId}`;

function toRecord(id: string, stored: StoredRecord): RefreshTokenRecord {
  return {
    id,
    familyId: stored.familyId,
    userId: stored.userId,
    createdAt: new Date(stored.createdAt),
    expiresAt: new Date(stored.expiresAt),
    familyExpiresAt: new Date(stored.familyExpiresAt),
    ...(stored.usedAt === undefined ? {} : { usedAt: new Date(stored.usedAt) }),
    ...(stored.claims === undefined ? {} : { claims: stored.claims }),
  };
}

function toFields(record: RefreshTokenRecord): Record<string, string> {
  return {
    familyId: record.familyId,
    userId: record.userId,
    createdAt: String(record.createdAt.getTime()),
    expiresAt: String(record.expiresAt.getTime()),
    familyExpiresAt: String(record.familyExpiresAt.getTime()),
    ...(record.usedAt === undefined
      ? {}
      : { usedAt: String(record.usedAt.getTime()) }),
    ...(record.claims === undefined
      ? {}
      : { claims: JSON.stringify(record.claims) }),
  };
}

@Injectable()
export class RefreshTokenRedisStore implements RefreshTokenStore {
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ refreshTokens: this });
  }

  async getRefreshToken(id: string): Promise<RefreshTokenRecord | undefined> {
    const fields = await this.redis.hgetall(tokenKey(id));
    if (Object.keys(fields).length === 0) {
      return undefined;
    }
    return toRecord(id, storedRecordSchema.parse(fields));
  }

  async saveRefreshToken(record: RefreshTokenRecord): Promise<void> {
    const key = tokenKey(record.id);
    const userKey = userFamiliesKey(record.userId);
    // The TTL runs from the save, not from the record's own times: the store
    // must keep a record for as long as its family can still refresh.
    const results = await this.redis
      .multi()
      .hset(key, toFields(record))
      .pexpire(key, REFRESH_FAMILY_MAX_LIFETIME_MS)
      .sadd(userKey, record.familyId)
      .pexpire(userKey, REFRESH_FAMILY_MAX_LIFETIME_MS)
      .exec();
    if (!results || results.some(([error]) => error !== null)) {
      throw new Error('Could not save refresh token');
    }
  }

  async markRefreshTokenUsed(id: string, at: Date): Promise<boolean> {
    const result = await this.redis.eval(
      MARK_USED_SCRIPT,
      1,
      tokenKey(id),
      String(at.getTime()),
    );
    return result === 1;
  }

  async revokeRefreshTokenFamily(familyId: string): Promise<void> {
    await this.redis.set(
      `${FAMILY_REVOKED_PREFIX}${familyId}`,
      '1',
      'PX',
      REFRESH_FAMILY_MAX_LIFETIME_MS,
    );
  }

  async isRefreshTokenFamilyRevoked(familyId: string): Promise<boolean> {
    const count = await this.redis.exists(
      `${FAMILY_REVOKED_PREFIX}${familyId}`,
    );
    return count === 1;
  }

  async revokeUserRefreshTokens(userId: string): Promise<void> {
    await this.redis.eval(
      REVOKE_USER_FAMILIES_SCRIPT,
      1,
      userFamiliesKey(userId),
      String(REFRESH_FAMILY_MAX_LIFETIME_MS),
      FAMILY_REVOKED_PREFIX,
    );
  }
}
