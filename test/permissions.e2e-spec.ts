import { Controller, Get, INestApplication } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/configure-app.js';
import { REDIS_CLIENT } from '../src/redis/redis.constants.js';
import type { Redis } from 'ioredis';
import { clearRateLimitCounters } from './support/rate-limit.js';
import { HasPermission } from '../src/roles/has-permission.policy.js';
import { Role } from '../src/roles/role.entity.js';
import { UserRole } from '../src/roles/user-role.entity.js';
import { User } from '../src/users/user.entity.js';

const password = 'correct-horse-battery';

@Controller('needs-roles-manage')
class NeedsRolesManageController {
  @Can(HasPermission, 'has', () => ['roles:manage'])
  @Get()
  read(): string {
    return 'ok';
  }
}

describe('permissions (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [NeedsRolesManageController],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    await clearRateLimitCounters(app.get<Redis>(REDIS_CLIENT));
    await dataSource.createQueryBuilder().delete().from(User).execute();
  });

  afterAll(async () => {
    await app.close();
  });

  async function signInAs(email: string): Promise<string> {
    await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({ email, password })
      .expect(201);
    const response = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email, password })
      .expect(200);
    return response.body.data.accessToken;
  }

  async function grantRole(email: string, roleName: string): Promise<void> {
    const user = await dataSource
      .getRepository(User)
      .findOneByOrFail({ email });
    const role = await dataSource
      .getRepository(Role)
      .findOneByOrFail({ name: roleName });
    await dataSource
      .getRepository(UserRole)
      .insert({ userId: user.id, roleId: role.id });
  }

  it('answers 403 when the user lacks the permission the route names', async () => {
    const accessToken = await signInAs('member@example.com');

    await request(app.getHttpServer())
      .get('/needs-roles-manage')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(403);
  });

  it('answers 200 when a role granted before the first request carries the permission', async () => {
    const email = 'admin@example.com';
    await signInAs(email);
    await grantRole(email, 'admin');
    const signIn = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email, password })
      .expect(200);

    await request(app.getHttpServer())
      .get('/needs-roles-manage')
      .set('Authorization', `Bearer ${signIn.body.data.accessToken}`)
      .expect(200);
  });
});
