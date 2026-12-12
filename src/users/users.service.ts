import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { isMysqlDuplicateEntry } from '../database/mysql-errors.js';
import { User } from './user.entity.js';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  async create(email: string): Promise<User> {
    try {
      return await this.users.save(this.users.create({ email }));
    } catch (error) {
      if (isMysqlDuplicateEntry(error)) {
        throw new ConflictException('Email already registered');
      }
      throw error;
    }
  }
}
