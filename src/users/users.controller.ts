import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { HasPermission } from '../roles/has-permission.policy.js';
import {
  type CreateUserInput,
  createUserSchema,
} from './create-user.schema.js';
import { User } from './user.entity.js';
import { UsersService } from './users.service.js';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Can(HasPermission, 'has', () => ['users:write'])
  @Post()
  create(
    @Body({ schema: createUserSchema }) body: CreateUserInput,
  ): Promise<User> {
    return this.users.create(body.email);
  }

  @Can(HasPermission, 'has', () => ['users:read'])
  @Get(':userId')
  async findOne(@Param('userId', ParseUUIDPipe) userId: string): Promise<User> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }
}
