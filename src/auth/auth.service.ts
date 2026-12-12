import { Injectable, UnauthorizedException } from '@nestjs/common';
import {
  IssuedTokens,
  PasswordHasher,
  TokenPair,
  TokenService,
} from '@nestjs/authentication';
import type { User } from '../users/user.entity.js';
import { UsersService } from '../users/users.service.js';
import type { SignInInput, SignUpInput } from './credentials.schema.js';

export type PublicUser = Pick<User, 'id' | 'email' | 'createdAt'>;

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  async signUp(input: SignUpInput): Promise<PublicUser> {
    const passwordHash = await this.passwordHasher.hash(input.password);
    const user = await this.users.register({
      email: input.email,
      passwordHash,
    });
    return { id: user.id, email: user.email, createdAt: user.createdAt };
  }

  async signIn(input: SignInInput): Promise<IssuedTokens> {
    const credentials = await this.users.findCredentials(input.email);
    const passwordMatches = await this.passwordHasher.verify(
      input.password,
      credentials?.passwordHash,
    );
    if (!credentials || !passwordMatches) {
      throw new UnauthorizedException('Invalid email or password');
    }
    return this.tokens.issue(credentials.id, { method: 'password' });
  }

  refresh(refreshToken: string): Promise<TokenPair> {
    return this.tokens.refresh(refreshToken, {
      claims: (current, userId) => this.requireExistingUser(userId, current),
    });
  }

  async revoke(refreshToken: string): Promise<void> {
    await this.tokens.revoke(refreshToken);
  }

  private async requireExistingUser(
    userId: string,
    claims: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new UnauthorizedException('Invalid refresh token');
    }
    return claims;
  }
}
