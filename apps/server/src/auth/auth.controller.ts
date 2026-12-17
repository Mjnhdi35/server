import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Public, type TokenPair } from '@nestjs/authentication';
import { Throttle } from '@nestjs/throttler';
import { AuthService, type PublicUser } from './auth.service.js';
import {
  type SignInInput,
  type SignUpInput,
  signInSchema,
  signUpSchema,
} from './credentials.schema.js';
import {
  type RefreshTokenBody,
  refreshTokenBodySchema,
} from './token.schema.js';

const SIGN_IN_LIMIT = { limit: 5, ttl: 60_000, blockDuration: 15 * 60_000 };
const TOKEN_LIMIT = { limit: 20, ttl: 60_000, blockDuration: 60_000 };

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('sign-up')
  signUp(
    @Body({ schema: signUpSchema }) body: SignUpInput,
  ): Promise<PublicUser> {
    return this.auth.signUp(body);
  }

  @Public()
  @Throttle({ default: SIGN_IN_LIMIT })
  @Post('sign-in')
  @HttpCode(200)
  signIn(@Body({ schema: signInSchema }) body: SignInInput) {
    return this.auth.signIn(body);
  }

  @Public()
  @Throttle({ default: TOKEN_LIMIT })
  @Post('token/refresh')
  @HttpCode(200)
  refresh(
    @Body({ schema: refreshTokenBodySchema }) body: RefreshTokenBody,
  ): Promise<TokenPair> {
    return this.auth.refresh(body.refreshToken);
  }

  @Public()
  @Throttle({ default: TOKEN_LIMIT })
  @Post('token/revoke')
  @HttpCode(200)
  revoke(
    @Body({ schema: refreshTokenBodySchema }) body: RefreshTokenBody,
  ): Promise<void> {
    return this.auth.revoke(body.refreshToken);
  }
}
