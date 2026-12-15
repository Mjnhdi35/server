import type { MigrationInterface, QueryRunner } from 'typeorm';

const permissions = [
  { id: '01a27000-0000-7000-8000-000000000001', name: 'schema:read' },
  { id: '01a27000-0000-7000-8000-000000000002', name: 'schema:write' },
  { id: '01a27000-0000-7000-8000-000000000003', name: 'records:read' },
  { id: '01a27000-0000-7000-8000-000000000004', name: 'records:write' },
];

export class AddSchemaAndRecordPermissions1797200000000 implements MigrationInterface {
  name = 'AddSchemaAndRecordPermissions1797200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const permission of permissions) {
      await queryRunner.query(
        "INSERT INTO permissions (id, name) VALUES (UNHEX(REPLACE(?, '-', '')), ?)",
        [permission.id, permission.name],
      );
    }
    await queryRunner.query(
      `INSERT INTO role_permissions (roleId, permissionId)
       SELECT r.id, p.id FROM roles r, permissions p
       WHERE r.name = 'admin' AND p.name IN (?)`,
      [permissions.map((permission) => permission.name)],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DELETE FROM permissions WHERE name IN (?)', [
      permissions.map((permission) => permission.name),
    ]);
  }
}
