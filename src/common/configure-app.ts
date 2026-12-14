import type { INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AllExceptionsFilter } from './filters/all-exceptions.filter.js';
import { ResponseEnvelopeInterceptor } from './interceptors/response-envelope.interceptor.js';

export function configureApp(app: INestApplication): void {
  app.getHttpAdapter().getInstance().set('query parser', 'extended');
  app.useGlobalInterceptors(new ResponseEnvelopeInterceptor(new Reflector()));
  app.useGlobalFilters(new AllExceptionsFilter());
}
