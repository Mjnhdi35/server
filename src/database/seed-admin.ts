import { emailSchema } from '../users/email.schema.js';
import { User } from '../users/user.entity.js';
import { Role } from '../roles/role.entity.js';
import { UserRole } from '../roles/user-role.entity.js';
import dataSource from './data-source.js';

const ADMIN_ROLE_NAME = 'admin';

const parsedEmail = emailSchema.safeParse(process.argv[2]);
if (!parsedEmail.success) {
  console.error('Usage: npm run db:seed:admin -- <email>');
  process.exitCode = 1;
} else {
  await grantAdmin(parsedEmail.data);
}

async function grantAdmin(email: string): Promise<void> {
  await dataSource.initialize();
  try {
    const user = await dataSource.getRepository(User).findOneBy({ email });
    if (!user) {
      throw new Error(`No user with email ${email}. Sign up first.`);
    }
    const role = await dataSource.getRepository(Role).findOneBy({
      name: ADMIN_ROLE_NAME,
    });
    if (!role) {
      throw new Error('The admin role is missing. Run npm run db:migrate.');
    }
    await dataSource
      .createQueryBuilder()
      .insert()
      .into(UserRole)
      .values({ userId: user.id, roleId: role.id })
      .orIgnore()
      .execute();
    console.log(`Admin role granted to ${email}`);
  } finally {
    await dataSource.destroy();
  }
}
