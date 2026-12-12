import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { AuthService, type PublicUser } from './auth.service.js';
import {
  type SignInInput,
  type SignUpInput,
  signInSchema,
  signUpSchema,
} from './credentials.schema.js';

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
}
