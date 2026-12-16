import { Test } from '@nestjs/testing';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { UnauthorizedException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UsersRepository } from '../users/users.repository.js';
import { AuthService } from './auth.service.js';

const password = 'correct-horse-battery';

describe('AuthService', () => {
  let service: AuthService;
  let users: {
    register: ReturnType<typeof vi.fn>;
    findCredentials: ReturnType<typeof vi.fn>;
  };
  let tokens: { issue: ReturnType<typeof vi.fn> };
  let hasher: PasswordHasher;

  beforeEach(async () => {
    hasher = new PasswordHasher({ logN: 10 });
    users = { register: vi.fn(), findCredentials: vi.fn() };
    tokens = {
      issue: vi.fn().mockResolvedValue({
        accessToken: 'a',
        expiresIn: 900,
        refreshToken: 'r',
      }),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersRepository, useValue: users },
        { provide: PasswordHasher, useValue: hasher },
        { provide: TokenService, useValue: tokens },
      ],
    }).compile();
    service = moduleRef.get(AuthService);
  });

  it('stores a hash of the password and returns the user without it', async () => {
    let storedHash = '';
    users.register.mockImplementation(
      async (input: { email: string; passwordHash: string }) => {
        storedHash = input.passwordHash;
        return {
          id: '0190f0a0-1b2c-7d3e-8f40-5a6b7c8d9e0f',
          email: input.email,
          createdAt: new Date('2026-12-12T00:00:00Z'),
          passwordHash: input.passwordHash,
        };
      },
    );

    const result = await service.signUp({ email: 'new@example.com', password });

    expect(storedHash).not.toContain(password);
    expect(await hasher.verify(password, storedHash)).toBe(true);
    expect(result).not.toHaveProperty('passwordHash');
    expect(result.email).toBe('new@example.com');
  });

  it('issues tokens for the user when the password matches', async () => {
    users.findCredentials.mockResolvedValue({
      id: 'user-1',
      passwordHash: await hasher.hash(password),
    });

    await service.signIn({ email: 'known@example.com', password });

    expect(tokens.issue).toHaveBeenCalledWith('user-1', { method: 'password' });
  });

  it('rejects a wrong password without issuing tokens', async () => {
    users.findCredentials.mockResolvedValue({
      id: 'user-1',
      passwordHash: await hasher.hash(password),
    });

    await expect(
      service.signIn({
        email: 'known@example.com',
        password: 'wrong-password-here',
      }),
    ).rejects.toThrow(new UnauthorizedException('Invalid email or password'));
    expect(tokens.issue).not.toHaveBeenCalled();
  });

  it('rejects an unknown email with the same error as a wrong password', async () => {
    users.findCredentials.mockResolvedValue(null);

    await expect(
      service.signIn({ email: 'unknown@example.com', password }),
    ).rejects.toThrow(new UnauthorizedException('Invalid email or password'));
    expect(tokens.issue).not.toHaveBeenCalled();
  });

  it('rejects an account that has no password set', async () => {
    users.findCredentials.mockResolvedValue({
      id: 'user-1',
      passwordHash: null,
    });

    await expect(
      service.signIn({ email: 'legacy@example.com', password }),
    ).rejects.toThrow(UnauthorizedException);
    expect(tokens.issue).not.toHaveBeenCalled();
  });
});
