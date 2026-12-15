import { DataSource } from 'typeorm';
import { Role } from '../roles/role.entity.js';
import { UserRole } from '../roles/user-role.entity.js';
import { User } from '../users/user.entity.js';
import { collectEntities } from './typeorm-metadata.js';

class OfflineDataSource extends DataSource {
  buildOffline(): Promise<void> {
    return this.buildMetadatas();
  }
}

describe('collectEntities', () => {
  async function entities() {
    const dataSource = new OfflineDataSource({
      type: 'mysql',
      database: 'offline',
      entities: [User, Role, UserRole],
    });
    await dataSource.buildOffline();
    return collectEntities(dataSource);
  }

  it('maps an entity class to its table, with @Unique as the unique index TypeORM makes for MySQL', async () => {
    const user = (await entities()).find((entity) => entity.entity === 'User');

    expect(user).toMatchObject({
      table: 'users',
      uniques: [],
      indexes: [{ name: 'UQ_users_email', columns: ['email'], unique: true }],
    });
  });

  it('reports what the entity hides from callers: unselected columns, soft delete and hooks', async () => {
    const user = (await entities()).find((entity) => entity.entity === 'User');
    const column = (name: string) =>
      user?.columns.find((candidate) => candidate.property === name);

    expect(column('passwordHash')).toMatchObject({
      selectedByDefault: false,
      nullable: true,
    });
    expect(column('deletedAt')).toMatchObject({ role: 'deleteDate' });
    expect(column('id')).toMatchObject({
      primary: true,
      hasTransformer: true,
      type: 'binary(16)',
    });
    expect(user?.listeners).toEqual([
      { event: 'before-insert', method: 'assignUuidV7' },
    ]);
  });

  it('reports foreign keys with the referenced entity and delete rule', async () => {
    const userRole = (await entities()).find(
      (entity) => entity.entity === 'UserRole',
    );

    expect(userRole?.foreignKeys).toContainEqual(
      expect.objectContaining({
        columns: ['userId'],
        referencedEntity: 'User',
        referencedTable: 'users',
        onDelete: 'CASCADE',
      }),
    );
  });
});
