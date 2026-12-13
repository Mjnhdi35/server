import type { DataSourceOptions } from 'typeorm';
import type { Env } from '../config/env.schema.js';
import { ColumnRegistry } from '../registry/column-registry.entity.js';
import { TableRegistry } from '../registry/table-registry.entity.js';
import { Permission } from '../roles/permission.entity.js';
import { Role } from '../roles/role.entity.js';
import { RolePermission } from '../roles/role-permission.entity.js';
import { UserRole } from '../roles/user-role.entity.js';
import { User } from '../users/user.entity.js';
import { AddRbacTablesAndPasswordHash1797058277931 } from './migrations/1797058277931-AddRbacTablesAndPasswordHash.js';
import { AddTableRegistry1797188435552 } from './migrations/1797188435552-AddTableRegistry.js';
import { CreateUsers1796979867656 } from './migrations/1796979867656-CreateUsers.js';
import { SeedDefaultRoles1797058300000 } from './migrations/1797058300000-SeedDefaultRoles.js';
import { UuidV7SoftDeleteUsers1797044000169 } from './migrations/1797044000169-UuidV7SoftDeleteUsers.js';

export function buildDataSourceOptions(env: Env): DataSourceOptions {
  return {
    type: 'mysql',
    host: env.DB_HOST,
    port: env.DB_PORT,
    database: env.DB_NAME,
    username: env.DB_USERNAME,
    password: env.DB_PASSWORD,
    entities: [
      User,
      Role,
      Permission,
      RolePermission,
      UserRole,
      TableRegistry,
      ColumnRegistry,
    ],
    migrations: [
      CreateUsers1796979867656,
      UuidV7SoftDeleteUsers1797044000169,
      AddRbacTablesAndPasswordHash1797058277931,
      SeedDefaultRoles1797058300000,
      AddTableRegistry1797188435552,
    ],
    synchronize: false,
    migrationsRun: false,
    // MySQL 8.4 defaults to caching_sha2_password, which needs TLS or the server's RSA key on a
    // first TCP login. Local and CI databases run on loopback without TLS, so the key is fetched
    // there. Production must use TLS and leave this off.
    extra: {
      allowPublicKeyRetrieval: env.NODE_ENV !== 'production',
    },
  };
}
