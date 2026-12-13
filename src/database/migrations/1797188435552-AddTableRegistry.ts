import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTableRegistry1797188435552 implements MigrationInterface {
  name = 'AddTableRegistry1797188435552';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE \`table_registry\` (\`id\` bigint UNSIGNED NOT NULL AUTO_INCREMENT, \`name\` varchar(64) NOT NULL, \`description\` varchar(255) NULL, \`is_system\` tinyint NOT NULL DEFAULT 0, \`version\` int NOT NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), UNIQUE INDEX \`UQ_table_registry_name\` (\`name\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`column_registry\` (\`id\` bigint UNSIGNED NOT NULL AUTO_INCREMENT, \`table_id\` bigint UNSIGNED NOT NULL, \`name\` varchar(64) NOT NULL, \`column_type\` varchar(32) NOT NULL, \`is_required\` tinyint NOT NULL DEFAULT 0, \`is_unique\` tinyint NOT NULL DEFAULT 0, \`position\` int NOT NULL, UNIQUE INDEX \`UQ_column_registry_table_position\` (\`table_id\`, \`position\`), UNIQUE INDEX \`UQ_column_registry_table_name\` (\`table_id\`, \`name\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `ALTER TABLE \`column_registry\` ADD CONSTRAINT \`FK_744750ed02ae1b8850fec24abc9\` FOREIGN KEY (\`table_id\`) REFERENCES \`table_registry\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`column_registry\` DROP FOREIGN KEY \`FK_744750ed02ae1b8850fec24abc9\``,
    );
    await queryRunner.query(
      `DROP INDEX \`UQ_column_registry_table_name\` ON \`column_registry\``,
    );
    await queryRunner.query(
      `DROP INDEX \`UQ_column_registry_table_position\` ON \`column_registry\``,
    );
    await queryRunner.query(`DROP TABLE \`column_registry\``);
    await queryRunner.query(
      `DROP INDEX \`UQ_table_registry_name\` ON \`table_registry\``,
    );
    await queryRunner.query(`DROP TABLE \`table_registry\``);
  }
}
