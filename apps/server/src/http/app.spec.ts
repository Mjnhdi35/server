import { Router } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { httpErrors } from '../common/errors/http-error.js';
import { WithMeta } from '../common/responses/api-response.js';
import { createHttpApp } from './app.js';
import type { RateLimitStore } from './rate-limit.js';
import { respond } from './respond.js';

const allowAll: RateLimitStore = {
  increment: () => Promise.resolve({ blocked: false, retryAfterMs: 0 }),
};

function appWith(router: Router, rateLimits: RateLimitStore = allowAll) {
  return createHttpApp({ routers: [router], rateLimits });
}

describe('createHttpApp', () => {
  it('wraps a handler result in the success envelope with the status it was given', async () => {
    const router = Router();
    router.post(
      '/things',
      respond(201, () => ({ id: 'x' })),
    );

    const response = await request(appWith(router)).post('/things');

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      status: 201,
      code: 'CREATED',
      message: null,
      data: { id: 'x' },
      meta: null,
    });
  });

  it('puts the meta of a WithMeta result beside the data', async () => {
    const router = Router();
    router.get(
      '/list',
      respond(200, () => new WithMeta([1, 2], { nextCursor: 'c' })),
    );

    const response = await request(appWith(router)).get('/list');

    expect(response.body).toMatchObject({
      data: [1, 2],
      meta: { nextCursor: 'c' },
    });
  });

  it('answers an unknown route with a 404 envelope', async () => {
    const response = await request(appWith(Router())).get('/missing');

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({
      code: 'NOT_FOUND',
      message: 'Cannot GET /missing',
    });
  });

  it('answers malformed JSON with a 400 envelope', async () => {
    const router = Router();
    router.post(
      '/things',
      respond(200, (request) => request.body),
    );

    const response = await request(appWith(router))
      .post('/things')
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('returns the validation issues of an HttpError in meta', async () => {
    const router = Router();
    router.post(
      '/things',
      respond(200, () => {
        throw httpErrors.validation(['title: Required']);
      }),
    );

    const response = await request(appWith(router)).post('/things');

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      code: 'VALIDATION_FAILED',
      meta: { details: ['title: Required'] },
    });
  });

  it('hides the message of an unexpected error behind a 500', async () => {
    const router = Router();
    router.get(
      '/boom',
      respond(200, () => {
        throw new Error('password authentication failed for user "app"');
      }),
    );

    const response = await request(appWith(router)).get('/boom');

    expect(response.status).toBe(500);
    expect(response.body).toMatchObject({ code: 'INTERNAL_ERROR' });
    expect(JSON.stringify(response.body)).not.toContain('password');
  });

  it('answers 429 with Retry-After when a client is over its limit', async () => {
    const blocked: RateLimitStore = {
      increment: () => Promise.resolve({ blocked: true, retryAfterMs: 2_500 }),
    };
    const router = Router();
    router.get(
      '/things',
      respond(200, () => 'ok'),
    );

    const response = await request(appWith(router, blocked)).get('/things');

    expect(response.status).toBe(429);
    expect(response.headers['retry-after']).toBe('3');
    expect(response.body).toMatchObject({ code: 'TOO_MANY_REQUESTS' });
  });
});
