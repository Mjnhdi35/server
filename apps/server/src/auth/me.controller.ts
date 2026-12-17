import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import type { AuthUser } from '../users/users.repository.js';
import type { PublicUser } from './auth.service.js';

@Controller('me')
export class MeController {
  @Can.Anyone()
  @Get()
  current(@CurrentUser() user: AuthUser): PublicUser {
    return { id: user.id, email: user.email, createdAt: user.createdAt };
  }
}
