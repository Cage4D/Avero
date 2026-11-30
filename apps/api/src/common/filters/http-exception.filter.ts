import {
    ArgumentsHost,
    Catch,
    ExceptionFilter,
    HttpException,
    HttpStatus,
    Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { CACHE_CONTROL_HEADER, NO_STORE } from '../enums/cache.js';
import { ErrorCode } from '../enums/error-codes.js';
import { REQUEST_ID_HEADER_LOWER } from '../enums/observability.js';
import {
    AppException,
    type ErrorBody,
    type ErrorEnvelope,
} from '../errors/app.exception.js';
import {
    SERVICE_UNAVAILABLE_MESSAGE,
    toAppException,
} from '../errors/error-map.js';
import { recordRequestError } from '../observability/span-errors.js';

export const INTERNAL_ERROR_MESSAGE = 'An unexpected error occurred.';
const FALLBACK_MESSAGE = 'The request could not be completed.';
const DETAIL_SEPARATOR = '; ';

/** Code for a plain Nest `HttpException`; anything unlisted is INTERNAL_ERROR. */
const CODE_BY_STATUS = new Map<number, ErrorCode>([
    [HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED],
    [HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHORIZED],
    [HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN],
    [HttpStatus.NOT_FOUND, ErrorCode.RESOURCE_NOT_FOUND],
    [HttpStatus.CONFLICT, ErrorCode.CONFLICT],
    [HttpStatus.PAYLOAD_TOO_LARGE, ErrorCode.PAYLOAD_TOO_LARGE],
    [HttpStatus.UNSUPPORTED_MEDIA_TYPE, ErrorCode.UNSUPPORTED_MEDIA],
    [HttpStatus.TOO_MANY_REQUESTS, ErrorCode.RATE_LIMITED],
    [HttpStatus.SERVICE_UNAVAILABLE, ErrorCode.SERVICE_UNAVAILABLE],
]);

const messageOf = (body: string | object): string => {
    if (typeof body === 'string') return body;
    const message = 'message' in body ? body.message : undefined;
    if (Array.isArray(message))
        return message.map(String).join(DETAIL_SEPARATOR);
    return typeof message === 'string' ? message : FALLBACK_MESSAGE;
};

const isServerError = (status: number): boolean =>
    status >= Number(HttpStatus.INTERNAL_SERVER_ERROR);

/** Set by the request-id middleware before anything can throw. */
const requestIdOf = (host: ArgumentsHost): string | undefined => {
    const id = host.switchToHttp().getRequest<Request>().headers[
        REQUEST_ID_HEADER_LOWER
    ];
    return typeof id === 'string' ? id : undefined;
};

/**
 * Every failure leaves as `{ error: { code, message, details? } }` (Phase 4 §1).
 * `X-Request-ID` is already on the response from the request-ID middleware, and the
 * throttler's `Retry-After` is set before it throws, so neither is touched here.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
    private readonly logger = new Logger(HttpExceptionFilter.name);

    catch(exception: unknown, host: ArgumentsHost): void {
        const mapped = toAppException(exception);
        const status =
            mapped instanceof HttpException
                ? mapped.getStatus()
                : HttpStatus.INTERNAL_SERVER_ERROR;

        if (isServerError(status)) {
            this.logInternalError(exception, status);
            recordRequestError(exception, requestIdOf(host));
        }

        const body: ErrorEnvelope = { error: this.bodyOf(mapped, status) };
        host.switchToHttp()
            .getResponse<Response>()
            .setHeader(CACHE_CONTROL_HEADER, NO_STORE)
            .status(status)
            .json(body);
    }

    private bodyOf(exception: unknown, status: number): ErrorBody {
        // Catalogue errors carry a message we wrote, so it is safe at any status.
        if (exception instanceof AppException) {
            const { code, message, details } = exception;
            return details ? { code, message, details } : { code, message };
        }
        const code = CODE_BY_STATUS.get(status) ?? ErrorCode.INTERNAL_ERROR;
        if (code === ErrorCode.SERVICE_UNAVAILABLE)
            return { code, message: SERVICE_UNAVAILABLE_MESSAGE };
        if (isServerError(status) || !(exception instanceof HttpException))
            return { code, message: INTERNAL_ERROR_MESSAGE };
        return { code, message: messageOf(exception.getResponse()) };
    }

    // Error tracking (I-13, Sprint 8) reports from here: every 5xx passes through.
    private logInternalError(exception: unknown, status: number): void {
        if (exception instanceof Error) {
            const cause =
                exception.cause instanceof Error
                    ? exception.cause.stack
                    : undefined;
            this.logger.error(
                `${status} ${exception.message}`,
                cause ?? exception.stack,
            );
            return;
        }
        this.logger.error(`${status} Non-error exception thrown`);
    }
}
