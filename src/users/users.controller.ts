import { Body, Controller, Post } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  type CreateUserInput,
  createUserSchema,
} from './create-user.schema.js';
import { User } from './user.entity.js';
import { UsersService } from './users.service.js';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Can.Anyone()
  @Post()
  create(
    @Body({ schema: createUserSchema }) body: CreateUserInput,
  ): Promise<User> {
    return this.users.create(body.email);
  }
}
