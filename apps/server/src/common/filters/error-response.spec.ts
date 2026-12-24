import { describe, expect, it } from 'vitest';
import { BusinessError } from '../errors/business-error.js';
import { httpErrors, HttpError } from '../errors/http-error.js';
import { classifyError } from './error-response.js';

describe('classifyError', () => {
  it('classifies a BusinessError as business with its own code and status', () => {
    const error = new BusinessError('TABLE_EXISTS', 'Table already exists');

    expect(classifyError(error)).toEqual({
      kind: 'business',
      statusCode: 409,
      body: {
        status: 409,
        code: 'TABLE_EXISTS',
        message: 'Table already exists',
        data: null,
        meta: null,
      },
    });
  });

  it('takes the status of a BusinessError from the error catalog', () => {
    const error = new BusinessError('INVALID_RECORD', 'title is required');

    expect(classifyError(error)).toMatchObject({
      statusCode: 422,
      body: { status: 422 },
    });
  });

  it('classifies an HttpError 404 as business with the NOT_FOUND code', () => {
    expect(classifyError(httpErrors.notFound('User not found'))).toEqual({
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
    const issues = ['title: Required'];

    expect(classifyError(httpErrors.validation(issues))).toMatchObject({
      statusCode: 400,
      body: {
        code: 'VALIDATION_FAILED',
        message: 'Validation failed',
        meta: { details: issues },
      },
    });
  });

  it('classifies malformed JSON from the body parser as a 400 BAD_REQUEST', () => {
    const parseError = Object.assign(new SyntaxError('Unexpected token'), {
      status: 400,
    });

    expect(classifyError(parseError)).toMatchObject({
      kind: 'business',
      statusCode: 400,
      body: { code: 'BAD_REQUEST', message: 'Unexpected token' },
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

  it('reports an HttpError 503 as a system SERVICE_UNAVAILABLE', () => {
    expect(
      classifyError(new HttpError(503, 'SERVICE_UNAVAILABLE', 'Down')),
    ).toMatchObject({
      kind: 'system',
      statusCode: 503,
      body: { status: 503, code: 'SERVICE_UNAVAILABLE' },
    });
  });
});
