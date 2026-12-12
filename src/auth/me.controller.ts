import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import type { User } from '../users/user.entity.js';
import type { PublicUser } from './auth.service.js';

@Controller('me')
export class MeController {
  @Can.Anyone()
  @Get()
  current(@CurrentUser() user: User): PublicUser {
    return { id: user.id, email: user.email, createdAt: user.createdAt };
  }
}
