import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import type {
  HamperErrorCode,
  HamperErrorResponse,
} from '../interfaces/hamper.interface';

@Catch()
export class HamperExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const body: HamperErrorResponse = {
      success: false,
      timestamp: new Date().toISOString(),
      error: {
        code: this.codeFor(status),
        message: this.messageFor(exception, status),
      },
    };

    response.status(status).json(body);
  }

  private codeFor(status: number): HamperErrorCode {
    if (status === 401) return 'UNAUTHORIZED';
    if (status === 404) return 'HAMPER_NOT_FOUND';
    if (status === 409) return 'HAMPER_CONFLICT';
    if (status >= 400 && status < 500) return 'VALIDATION_ERROR';
    return 'INTERNAL_SERVER_ERROR';
  }

  private messageFor(exception: unknown, status: number): string {
    if (!(exception instanceof HttpException)) return 'Internal server error';

    const response = exception.getResponse();
    if (typeof response === 'string') return response;
    if (
      typeof response === 'object' &&
      response !== null &&
      'message' in response
    ) {
      const message = response.message;
      return Array.isArray(message) ? message.join(', ') : String(message);
    }

    return status === 500 ? 'Internal servers error' : exception.message;
  }
}
