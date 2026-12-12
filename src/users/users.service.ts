import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { isMysqlDuplicateEntry } from '../database/mysql-errors.js';
import { DEFAULT_ROLE_NAME } from '../roles/roles.constants.js';
import { Role } from '../roles/role.entity.js';
import { UserRole } from '../roles/user-role.entity.js';
import { User } from './user.entity.js';

export type CredentialRecord = {
  readonly id: string;
  readonly passwordHash: string | null;
};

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

  async register(input: {
    email: string;
    passwordHash: string;
  }): Promise<User> {
    try {
      return await this.users.manager.transaction(async (manager) => {
        const user = await manager.save(manager.create(User, input));
        const defaultRole = await manager.findOneByOrFail(Role, {
          name: DEFAULT_ROLE_NAME,
        });
        await manager.insert(UserRole, {
          userId: user.id,
          roleId: defaultRole.id,
        });
        return user;
      });
    } catch (error) {
      if (isMysqlDuplicateEntry(error)) {
        throw new ConflictException('Email already registered');
      }
      throw error;
    }
  }

  findById(id: string): Promise<User | null> {
    return this.users.findOneBy({ id });
  }

  findCredentials(email: string): Promise<CredentialRecord | null> {
    return this.users
      .createQueryBuilder('user')
      .select(['user.id', 'user.passwordHash'])
      .where('user.email = :email', { email })
      .getOne();
  }
}
