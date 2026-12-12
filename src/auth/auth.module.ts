import { Module } from '@nestjs/common';
import { AuthenticationModule } from '@nestjs/authentication';
import { envSchema } from '../config/env.schema.js';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuth } from './jwt-auth.provider.js';

@Module({
  imports: [
    AuthenticationModule.forRootAsync({
      useFactory: () => {
        const env = envSchema.parse(process.env);
        return {
          accessToken: { key: env.JWT_SECRET, ttl: '15m' },
          refreshToken: { ttl: '14d' },
        };
      },
    }),
    UsersModule,
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtAuth],
})
export class AuthModule {}
