import { Controller, Delete, Get, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../configure-app.js';
import { BusinessError } from '../errors/business-error.js';
import { WithMeta } from '../responses/api-response.js';

@Controller('probe')
class ProbeController {
  @Get('value')
  value(): { name: string } {
    return { name: 'ok' };
  }

  @Post('value')
  create(): { name: string } {
    return { name: 'new' };
  }

  @Get('list')
  list(): WithMeta {
    return new WithMeta([{ name: 'a' }], { nextCursor: '1' });
  }

  @Delete('value')
  remove(): void {
    return undefined;
  }

  @Get('missing')
  missing(): never {
    throw new BusinessError('RECORD_NOT_FOUND', 'Thing not found');
  }

  @Get('boom')
  boom(): never {
    throw new Error('database password leaked here');
  }
}

describe('response shape', () => {
  let app: NestExpressApplication;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ProbeController],
    }).compile();

    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('wraps a returned value with its status and code', async () => {
    await request(app.getHttpServer())
      .get('/probe/value')
      .expect(200, {
        status: 200,
        code: 'OK',
        message: null,
        data: { name: 'ok' },
        meta: null,
      });
  });

  it('reports the status that the route answers with', async () => {
    const response = await request(app.getHttpServer())
      .post('/probe/value')
      .expect(201);

    expect(response.body).toMatchObject({ status: 201, code: 'CREATED' });
  });

  it('puts the meta of a list beside its data', async () => {
    const response = await request(app.getHttpServer()).get('/probe/list');

    expect(response.body).toMatchObject({
      data: [{ name: 'a' }],
      meta: { nextCursor: '1' },
    });
  });

  it('answers a route that returns nothing with null data', async () => {
    const response = await request(app.getHttpServer())
      .delete('/probe/value')
      .expect(200);

    expect(response.body).toMatchObject({ status: 200, data: null });
  });

  it('answers an error in the same shape', async () => {
    await request(app.getHttpServer()).get('/probe/missing').expect(404, {
      status: 404,
      code: 'RECORD_NOT_FOUND',
      message: 'Thing not found',
      data: null,
      meta: null,
    });
  });

  it('answers an unexpected error without its internal message', async () => {
    await request(app.getHttpServer()).get('/probe/boom').expect(500, {
      status: 500,
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
      data: null,
      meta: null,
    });
  });
});
