import { Controller, Get, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../configure-app.js';
import { SkipResponseEnvelope } from '../decorators/skip-response-envelope.decorator.js';

@Controller('probe')
class ProbeController {
  @Get('value')
  value(): { name: string } {
    return { name: 'ok' };
  }

  @Get('raw')
  @SkipResponseEnvelope()
  raw(): { name: string } {
    return { name: 'raw' };
  }

  @Get('boom')
  boom(): never {
    throw new Error('database password leaked here');
  }
}

describe('ResponseEnvelopeInterceptor', () => {
  let app: INestApplication;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ProbeController],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('wraps a returned value under data', async () => {
    await request(app.getHttpServer())
      .get('/probe/value')
      .expect(200, { data: { name: 'ok' } });
  });

  it('leaves a route marked SkipResponseEnvelope unwrapped', async () => {
    await request(app.getHttpServer())
      .get('/probe/raw')
      .expect(200, { name: 'raw' });
  });

  it('answers an unexpected error with the error envelope and no internal message', async () => {
    const response = await request(app.getHttpServer()).get('/probe/boom');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
  });
});
