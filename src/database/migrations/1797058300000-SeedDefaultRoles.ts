import type { MigrationInterface, QueryRunner } from 'typeorm';

const permissions = [
  { id: '01a26905-5876-7e60-8d9f-e526c1f083a5', name: 'users:read' },
  { id: '01a26905-5876-744c-a566-b84403ca15f8', name: 'users:write' },
  { id: '01a26905-5876-7cfe-a535-6eb2e319d061', name: 'roles:manage' },
];

const roles = [
  { id: '01a26905-5876-703b-8aed-2d64fe7ff7a7', name: 'admin' },
  { id: '01a26905-5876-71cd-82c9-d7ed82cf9357', name: 'member' },
];

const grants = [
  { role: 'admin', permission: 'users:read' },
  { role: 'admin', permission: 'users:write' },
  { role: 'admin', permission: 'roles:manage' },
  { role: 'member', permission: 'users:read' },
];

export class SeedDefaultRoles1797058300000 implements MigrationInterface {
  name = 'SeedDefaultRoles1797058300000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const permission of permissions) {
      await queryRunner.query(
        "INSERT INTO permissions (id, name) VALUES (UNHEX(REPLACE(?, '-', '')), ?)",
        [permission.id, permission.name],
      );
    }
    for (const role of roles) {
      await queryRunner.query(
        "INSERT INTO roles (id, name) VALUES (UNHEX(REPLACE(?, '-', '')), ?)",
        [role.id, role.name],
      );
    }
    for (const grant of grants) {
      await queryRunner.query(
        `INSERT INTO role_permissions (roleId, permissionId)
         SELECT r.id, p.id FROM roles r, permissions p
         WHERE r.name = ? AND p.name = ?`,
        [grant.role, grant.permission],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DELETE FROM roles WHERE name IN (?)', [
      roles.map((role) => role.name),
    ]);
    await queryRunner.query('DELETE FROM permissions WHERE name IN (?)', [
      permissions.map((permission) => permission.name),
    ]);
  }
}
