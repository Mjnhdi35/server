import { PasswordHasher } from '@nestjs/authentication';
import {
  connectRegistry,
  disconnect,
  idOf,
  resetRegistry,
  type RegistryTestContext,
} from '../registry/support/registry-database.js';

const password = 'correct-horse-battery';

describe('users, roles and permissions through the records service (integration)', () => {
  let context: RegistryTestContext;
  let records: RegistryTestContext['records'];

  beforeAll(async () => {
    context = await connectRegistry();
    records = context.records;
  });

  afterAll(async () => {
    await disconnect(context);
  });

  beforeEach(async () => {
    await resetRegistry(context);
  });

  const roleId = async (name: string): Promise<string> => {
    const { items } = await records.list('roles', {
      filter: { name },
    });
    const [role] = items;
    if (role === undefined) {
      throw new Error(`No role ${name}`);
    }
    return idOf(role);
  };

  const makeAdmin = async (
    email: string,
  ): Promise<{ user: string; link: string }> => {
    const user = idOf(await records.create('users', { email }));
    const link = idOf(
      await records.create('user_roles', {
        user_id: user,
        role_id: await roleId('admin'),
      }),
    );
    return { user, link };
  };

  it('creates a user with a uuid id, stores only a hash and never returns it', async () => {
    const user = await records.create('users', {
      email: '  Ada@Example.COM ',
      password,
    });

    expect(user).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      email: 'ada@example.com',
      created_at: expect.any(String),
      updated_at: expect.any(String),
      deleted_at: null,
    });
    const { password_hash: hash } = await context
      .knex('users')
      .where({ email: 'ada@example.com' })
      .first('password_hash');
    expect(
      await new PasswordHasher({ logN: 10 }).verify(password, String(hash)),
    ).toBe(true);
  });

  it('refuses a duplicate email, a short password and a read-only column', async () => {
    await records.create('users', { email: 'a@example.com' });

    await expect(
      records.create('users', { email: 'A@example.com' }),
    ).rejects.toMatchObject({ code: 'DUPLICATE_RECORD', status: 409 });
    await expect(
      records.create('users', { email: 'b@example.com', password: 'short' }),
    ).rejects.toMatchObject({ code: 'INVALID_RECORD' });
    await expect(
      records.create('users', {
        email: 'c@example.com',
        created_at: '2026-01-01T00:00:00Z',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_RECORD' });
  });

  it('refuses to filter or select the hidden password hash', async () => {
    await expect(
      records.list('users', { fields: 'password_hash' }),
    ).rejects.toMatchObject({ code: 'INVALID_QUERY' });
    await expect(
      records.list('users', { filter: { password_hash: 'x' } }),
    ).rejects.toMatchObject({ code: 'INVALID_QUERY' });
  });

  it('gives a role to a user, reads it through the reference, and never changes it in place', async () => {
    const user = idOf(
      await records.create('users', { email: 'a@example.com' }),
    );
    const role = idOf(await records.create('roles', { name: 'editor' }));
    const link = await records.create('user_roles', {
      user_id: user,
      role_id: role,
    });

    expect(
      await records.get('user_roles', idOf(link), {
        fields: 'id,role_id.name',
      }),
    ).toEqual({ id: idOf(link), role_id: { name: 'editor' } });
    await expect(
      records.update('user_roles', idOf(link), { role_id: role }),
    ).rejects.toMatchObject({ code: 'ROW_NOT_UPDATABLE', status: 422 });
    await expect(
      records.create('user_roles', { user_id: user, role_id: role }),
    ).rejects.toMatchObject({ code: 'DUPLICATE_RECORD' });
  });

  it('grants a table action to a role, which its holders then have', async () => {
    const user = idOf(
      await records.create('users', { email: 'a@example.com' }),
    );
    const role = idOf(await records.create('roles', { name: 'auditor' }));
    await records.create('user_roles', { user_id: user, role_id: role });
    expect(await context.access.can(user, 'changeset_log', 'read')).toBe(false);

    const grant = await records.create('table_permissions', {
      role_id: role,
      table_id: (await context.store.get()).get('changeset_log')?.id,
      action: 'read',
    });

    expect(await context.access.can(user, 'changeset_log', 'read')).toBe(true);
    await records.remove('table_permissions', idOf(grant));
    expect(await context.access.can(user, 'changeset_log', 'read')).toBe(false);
  });

  it('refuses a permission on a table that is not registered', async () => {
    const role = idOf(await records.create('roles', { name: 'auditor' }));

    await expect(
      records.create('table_permissions', {
        role_id: role,
        table_id: '999999',
        action: 'read',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_RECORD' });
  });

  it('refuses every change that would leave no admin', async () => {
    const { user, link } = await makeAdmin('root@example.com');
    const admin = await roleId('admin');

    for (const change of [
      () => records.remove('users', user),
      () => records.remove('user_roles', link),
      () => records.update('roles', admin, { is_admin: false }),
      () => records.remove('roles', admin),
    ]) {
      await expect(change()).rejects.toMatchObject({
        code: 'LAST_ADMIN',
        status: 409,
      });
    }

    await makeAdmin('second@example.com');
    await records.remove('users', user);
    await expect(records.get('users', user)).rejects.toMatchObject({
      code: 'RECORD_NOT_FOUND',
    });
  });

  it('refuses a write to a system table that has no writer', async () => {
    await expect(
      records.create('changeset_log', { name: 'x', operations: '[]' }),
    ).rejects.toMatchObject({ code: 'SYSTEM_TABLE', status: 403 });
  });
});
