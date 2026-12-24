import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createAppContainer } from '../src/app/container.js';
import { loadEnv } from '../src/config/load-env.js';
import { healthRouter } from '../src/health/health.routes.js';
import { createHttpApp } from '../src/http/app.js';

const env = await loadEnv();
const container = createAppContainer(env);
const services = container.cradle;
const app = createHttpApp({
  routers: [
    healthRouter({ knex: services.knex, redis: services.redisService }),
  ],
  rateLimits: services.rateLimits,
});

afterAll(async () => {
  await container.dispose();
});

describe('health routes', () => {
  it('answers /health with 200 and the success envelope', async () => {
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ code: 'OK', data: { status: 'ok' } });
  });

  it('answers /ready with 200 when the database and Redis respond', async () => {
    const response = await request(app).get('/ready');

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      status: 'ok',
      details: { database: { status: 'up' }, redis: { status: 'up' } },
    });
  });
});
