import {
  BadRequestException,
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { BusinessError } from '../errors/business-error.js';
import { classifyError } from './error-response.js';

describe('classifyError', () => {
  it('classifies a BusinessError as business with its own code and status', () => {
    const error = new BusinessError(
      'EMAIL_TAKEN',
      'Email is already used',
      409,
    );

    expect(classifyError(error)).toEqual({
      kind: 'business',
      statusCode: 409,
      body: {
        error: { code: 'EMAIL_TAKEN', message: 'Email is already used' },
      },
    });
  });

  it('answers 422 for a BusinessError created without a status', () => {
    const error = new BusinessError('ORDER_LOCKED', 'Order is locked');

    expect(classifyError(error).statusCode).toBe(422);
  });

  it('classifies a framework 404 as business with the NOT_FOUND code', () => {
    expect(classifyError(new NotFoundException('User not found'))).toEqual({
      kind: 'business',
      statusCode: 404,
      body: { error: { code: 'NOT_FOUND', message: 'User not found' } },
    });
  });

  it('exposes validation issues as details under VALIDATION_FAILED', () => {
    const issues = [{ path: ['title'], message: 'Required' }];

    expect(classifyError(new BadRequestException(issues))).toEqual({
      kind: 'business',
      statusCode: 400,
      body: {
        error: {
          code: 'VALIDATION_FAILED',
          message: 'Validation failed',
          details: issues,
        },
      },
    });
  });

  it('hides the message of an unknown error behind a generic system 500', () => {
    const result = classifyError(
      new Error('connect ECONNREFUSED 10.0.0.5:3306'),
    );

    expect(result).toEqual({
      kind: 'system',
      statusCode: 500,
      body: {
        error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
      },
    });
  });

  it('reports a 503 from a health check as a system SERVICE_UNAVAILABLE', () => {
    expect(classifyError(new ServiceUnavailableException())).toEqual({
      kind: 'system',
      statusCode: 503,
      body: {
        error: { code: 'SERVICE_UNAVAILABLE', message: 'Service unavailable' },
      },
    });
  });

  it('keeps the message of an HttpException created from a plain string', () => {
    expect(classifyError(new HttpException('Teapot', 418))).toEqual({
      kind: 'business',
      statusCode: 418,
      body: { error: { code: 'REQUEST_FAILED', message: 'Teapot' } },
    });
  });
});
