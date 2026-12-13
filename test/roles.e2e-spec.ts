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
const testerRoleName = 'e2e-tester';
const unknownRoleId = '0190f2b0-0000-7000-8000-000000000000';

@Controller('needs-roles-manage')
class NeedsRolesManageController {
  @Can(HasPermission, 'has', () => ['roles:manage'])
  @Get()
  read(): string {
    return 'ok';
  }
}

describe('roles (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let adminToken: string;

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
    await dataSource
      .createQueryBuilder()
      .delete()
      .from(Role)
      .where('name = :name', { name: testerRoleName })
      .execute();
    adminToken = await signUpWithRole('admin@example.com', 'admin');
  });

  afterAll(async () => {
    await dataSource.createQueryBuilder().delete().from(User).execute();
    await dataSource
      .createQueryBuilder()
      .delete()
      .from(Role)
      .where('name = :name', { name: testerRoleName })
      .execute();
    await app.close();
  });

  async function signUpWithRole(
    email: string,
    roleName: string,
  ): Promise<string> {
    const signUp = await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({ email, password })
      .expect(201);
    const user = await dataSource.getRepository(User).findOneByOrFail({
      email,
    });
    const role = await dataSource
      .getRepository(Role)
      .findOneByOrFail({ name: roleName });
    await dataSource
      .getRepository(UserRole)
      .insert({ userId: user.id, roleId: role.id });
    const signIn = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email, password })
      .expect(200);
    expect(signUp.body.data.id).toBe(user.id);
    return signIn.body.data.accessToken;
  }

  async function signUpMember(
    email: string,
  ): Promise<{ id: string; accessToken: string }> {
    const signUp = await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({ email, password })
      .expect(201);
    const signIn = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email, password })
      .expect(200);
    return {
      id: signUp.body.data.id,
      accessToken: signIn.body.data.accessToken,
    };
  }

  async function createTesterRole(): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: testerRoleName })
      .expect(201);
    return response.body.data.id;
  }

  it('answers 403 to a member who tries to create a role', async () => {
    const member = await signUpMember('member@example.com');

    await request(app.getHttpServer())
      .post('/roles')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ name: testerRoleName })
      .expect(403);
  });

  it('answers 409 when the role name already exists', async () => {
    await createTesterRole();

    await request(app.getHttpServer())
      .post('/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: testerRoleName })
      .expect(409);
  });

  it('answers 400 for a role name with uppercase letters', async () => {
    await request(app.getHttpServer())
      .post('/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Bad Name' })
      .expect(400);
  });

  it('answers 404 when assigning a role that does not exist', async () => {
    const member = await signUpMember('target@example.com');

    await request(app.getHttpServer())
      .put(`/users/${member.id}/roles/${unknownRoleId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);
  });

  it('gives a user the permissions of a role at once, without waiting for the cache to expire', async () => {
    const roleId = await createTesterRole();
    const target = await signUpMember('gains@example.com');
    await request(app.getHttpServer())
      .get('/needs-roles-manage')
      .set('Authorization', `Bearer ${target.accessToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .put(`/roles/${roleId}/permissions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ permissions: ['roles:manage'] })
      .expect(200);
    await request(app.getHttpServer())
      .put(`/users/${target.id}/roles/${roleId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/needs-roles-manage')
      .set('Authorization', `Bearer ${target.accessToken}`)
      .expect(200);
  });

  it('answers 403 at once after the role is removed from the user', async () => {
    const roleId = await createTesterRole();
    const target = await signUpMember('removed@example.com');
    await request(app.getHttpServer())
      .put(`/roles/${roleId}/permissions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ permissions: ['roles:manage'] })
      .expect(200);
    await request(app.getHttpServer())
      .put(`/users/${target.id}/roles/${roleId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get('/needs-roles-manage')
      .set('Authorization', `Bearer ${target.accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/users/${target.id}/roles/${roleId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .get('/needs-roles-manage')
      .set('Authorization', `Bearer ${target.accessToken}`)
      .expect(403);
  });
});
