import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Public, type TokenPair } from '@nestjs/authentication';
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
  @Post('sign-in')
  @HttpCode(200)
  signIn(@Body({ schema: signInSchema }) body: SignInInput) {
    return this.auth.signIn(body);
  }

  @Public()
  @Post('token/refresh')
  @HttpCode(200)
  refresh(
    @Body({ schema: refreshTokenBodySchema }) body: RefreshTokenBody,
  ): Promise<TokenPair> {
    return this.auth.refresh(body.refreshToken);
  }

  @Public()
  @Post('token/revoke')
  @HttpCode(200)
  revoke(
    @Body({ schema: refreshTokenBodySchema }) body: RefreshTokenBody,
  ): Promise<void> {
    return this.auth.revoke(body.refreshToken);
  }
}
