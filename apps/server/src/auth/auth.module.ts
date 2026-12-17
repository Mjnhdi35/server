import { Module } from '@nestjs/common';
import { AuthenticationModule } from '@nestjs/authentication';
import { envSchema } from '../config/env.schema.js';
import { RedisModule } from '../redis/redis.module.js';
import { UsersModule } from '../users/users.module.js';
import {
  ACCESS_TOKEN_TTL,
  REFRESH_FAMILY_MAX_LIFETIME_MS,
  REFRESH_TOKEN_TTL,
} from './auth.constants.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuth } from './jwt-auth.provider.js';
import { MeController } from './me.controller.js';
import { RefreshTokenRedisStore } from './refresh-token.redis-store.js';

@Module({
  imports: [
    AuthenticationModule.forRootAsync({
      useFactory: () => {
        const env = envSchema.parse(process.env);
        return {
          accessToken: { key: env.JWT_SECRET, ttl: ACCESS_TOKEN_TTL },
          refreshToken: {
            ttl: REFRESH_TOKEN_TTL,
            absoluteTtl: REFRESH_FAMILY_MAX_LIFETIME_MS,
          },
        };
      },
    }),
    RedisModule,
    UsersModule,
  ],
  controllers: [AuthController, MeController],
  providers: [AuthService, JwtAuth, RefreshTokenRedisStore],
})
export class AuthModule {}
