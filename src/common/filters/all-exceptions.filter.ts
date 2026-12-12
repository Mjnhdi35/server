import { ArgumentsHost, Catch, ExceptionFilter, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { classifyError } from './error-response.js';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const { kind, statusCode, body } = classifyError(exception);

    if (kind === 'system') {
      this.logger.error(
        exception instanceof Error ? exception.stack : exception,
      );
    }

    host.switchToHttp().getResponse<Response>().status(statusCode).json(body);
  }
}
