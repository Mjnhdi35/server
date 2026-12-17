import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/configure-app.js';
import { RedisService } from '../src/redis/redis.service.js';

describe('health checks (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers 200 on /health without touching the database', async () => {
    await request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect((res) => {
        expect(res.body).toMatchObject({ status: 200, data: { status: 'ok' } });
      });
  });

  it('answers 200 on /ready when the database and redis both answer', async () => {
    await request(app.getHttpServer())
      .get('/ready')
      .expect(200)
      .expect((res) => {
        expect(res.body.data.info.database.status).toBe('up');
        expect(res.body.data.info.redis.status).toBe('up');
      });
  });
});

describe('readiness when redis is down (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(RedisService)
      .useValue({
        ping: vi.fn().mockRejectedValue(new Error('connect ECONNREFUSED')),
        onModuleDestroy: vi.fn(),
      })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers 503 on /ready with the generic error body and no redis error detail', async () => {
    await request(app.getHttpServer())
      .get('/ready')
      .expect(503)
      .expect((res) => {
        expect(res.body).toEqual({
          status: 503,
          code: 'SERVICE_UNAVAILABLE',
          message: 'Service unavailable',
          data: null,
          meta: null,
        });
        expect(JSON.stringify(res.body)).not.toContain('ECONNREFUSED');
      });
  });
});
