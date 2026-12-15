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
        status: 409,
        code: 'EMAIL_TAKEN',
        message: 'Email is already used',
        data: null,
        meta: null,
      },
    });
  });

  it('answers 422 for a BusinessError created without a status', () => {
    const error = new BusinessError('ORDER_LOCKED', 'Order is locked');

    expect(classifyError(error)).toMatchObject({
      statusCode: 422,
      body: { status: 422 },
    });
  });

  it('classifies a framework 404 as business with the NOT_FOUND code', () => {
    expect(classifyError(new NotFoundException('User not found'))).toEqual({
      kind: 'business',
      statusCode: 404,
      body: {
        status: 404,
        code: 'NOT_FOUND',
        message: 'User not found',
        data: null,
        meta: null,
      },
    });
  });

  it('puts validation issues in meta under VALIDATION_FAILED', () => {
    const issues = [{ path: ['title'], message: 'Required' }];

    expect(classifyError(new BadRequestException(issues))).toMatchObject({
      statusCode: 400,
      body: {
        code: 'VALIDATION_FAILED',
        message: 'Validation failed',
        meta: { details: issues },
      },
    });
  });

  it('hides the message of an unknown error behind a generic system 500', () => {
    const result = classifyError(
      new Error('connect ECONNREFUSED 10.0.0.5:3306'),
    );

    expect(result).toMatchObject({
      kind: 'system',
      statusCode: 500,
      body: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
    expect(JSON.stringify(result)).not.toContain('ECONNREFUSED');
  });

  it('reports a 503 from a health check as a system SERVICE_UNAVAILABLE', () => {
    expect(classifyError(new ServiceUnavailableException())).toMatchObject({
      kind: 'system',
      statusCode: 503,
      body: { status: 503, code: 'SERVICE_UNAVAILABLE' },
    });
  });

  it('keeps the message of an HttpException created from a plain string', () => {
    expect(classifyError(new HttpException('Teapot', 418))).toMatchObject({
      statusCode: 418,
      body: { status: 418, code: 'REQUEST_FAILED', message: 'Teapot' },
    });
  });
});
