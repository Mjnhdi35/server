import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/configure-app.js';
import { Role } from '../src/roles/role.entity.js';
import { RolePermission } from '../src/roles/role-permission.entity.js';
import { UserRole } from '../src/roles/user-role.entity.js';
import { User } from '../src/users/user.entity.js';

describe('RBAC schema (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  it('seeds admin with every permission and member with users:read only', async () => {
    const grants = await dataSource.getRepository(RolePermission).find({
      relations: { role: true, permission: true },
    });

    const seededRoles = new Set(['admin', 'member']);
    const granted = grants
      .filter((grant) => seededRoles.has(grant.role.name))
      .map((grant) => `${grant.role.name}:${grant.permission.name}`);
    expect(granted.sort()).toEqual([
      'admin:records:read',
      'admin:records:write',
      'admin:roles:manage',
      'admin:schema:read',
      'admin:schema:write',
      'admin:users:read',
      'admin:users:write',
      'member:users:read',
    ]);
  });

  it('rejects a second role with the same name', async () => {
    const roles = dataSource.getRepository(Role);
    const name = `duplicate-${Date.now()}`;
    await roles.save(roles.create({ name }));

    await expect(roles.save(roles.create({ name }))).rejects.toThrow();

    await roles.delete({ name });
  });

  it('removes the role assignments of a user when the user is deleted', async () => {
    const users = dataSource.getRepository(User);
    const userRoles = dataSource.getRepository(UserRole);
    const member = await dataSource
      .getRepository(Role)
      .findOneByOrFail({ name: 'member' });
    const user = await users.save(
      users.create({ email: `rbac-${Date.now()}@example.com` }),
    );
    await userRoles.insert({ userId: user.id, roleId: member.id });

    await users.delete({ id: user.id });

    expect(await userRoles.countBy({ userId: user.id })).toBe(0);
  });

  it('loads the password hash only when a query asks for it', async () => {
    const users = dataSource.getRepository(User);
    const user = await users.save(
      users.create({
        email: `hash-${Date.now()}@example.com`,
        passwordHash: 'stored-hash',
      }),
    );

    const plain = await users.findOneByOrFail({ id: user.id });
    const withHash = await users.findOneOrFail({
      where: { id: user.id },
      select: { id: true, passwordHash: true },
    });

    await users.delete({ id: user.id });
    expect(plain.passwordHash).toBeUndefined();
    expect(withHash.passwordHash).toBe('stored-hash');
  });
});
