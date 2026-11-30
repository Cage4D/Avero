import {
    BadRequestException,
    ForbiddenException,
    HttpException,
    HttpStatus,
    Logger,
    NotFoundException,
    UnauthorizedException,
} from '@nestjs/common';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { Prisma } from '../../../generated/prisma/client.js';
import { CACHE_CONTROL_HEADER, NO_STORE } from '../enums/cache.js';
import { ErrorCode } from '../enums/error-codes.js';
import { UNIQUE_VIOLATION } from '../enums/prisma.js';
import { AppException, type ErrorEnvelope } from '../errors/app.exception.js';
import {
    ALREADY_EXISTS_MESSAGE,
    SERVICE_UNAVAILABLE_MESSAGE,
} from '../errors/error-map.js';
import { RepoError } from '../errors/repo.error.js';
import {
    HttpExceptionFilter,
    INTERNAL_ERROR_MESSAGE,
} from './http-exception.filter.js';

const respond = (exception: unknown) => {
    const json = jest.fn((body: ErrorEnvelope) => body);
    const res = {
        setHeader: jest.fn().mockReturnThis(),
        status: jest.fn().mockReturnThis(),
        json,
    };
    new HttpExceptionFilter().catch(
        exception,
        new ExecutionContextHost([{ headers: {} }, res]),
    );
    const [[body]] = json.mock.calls;
    return { res, body };
};

const repoError = (cause: unknown) =>
    new RepoError(
        'Failed to create user',
        HttpStatus.INTERNAL_SERVER_ERROR,
        cause,
    );

describe('HttpExceptionFilter', () => {
    let errorSpy: jest.SpyInstance;

    beforeEach(() => {
        errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    });

    afterEach(() => {
        errorSpy.mockRestore();
    });

    it('answers an AppException with its code, status, message and details', () => {
        const { res, body } = respond(
            new AppException(ErrorCode.OPTION_NOT_AVAILABLE, 'Not offered', {
                codes: ['paint-x'],
            }),
        );

        expect(res.status).toHaveBeenCalledWith(
            HttpStatus.UNPROCESSABLE_ENTITY,
        );
        expect(body).toEqual({
            error: {
                code: ErrorCode.OPTION_NOT_AVAILABLE,
                message: 'Not offered',
                details: { codes: ['paint-x'] },
            },
        });
        expect(errorSpy).not.toHaveBeenCalled();
    });

    it('omits details when there are none', () => {
        const { body } = respond(
            new AppException(ErrorCode.MODEL_NOT_FOUND, 'Model not found'),
        );

        expect(body).toEqual({
            error: {
                code: ErrorCode.MODEL_NOT_FOUND,
                message: 'Model not found',
            },
        });
    });

    it('marks every error response no-store', () => {
        const { res } = respond(new NotFoundException());

        expect(res.setHeader).toHaveBeenCalledWith(
            CACHE_CONTROL_HEADER,
            NO_STORE,
        );
    });

    it.each([
        [new BadRequestException('bad'), ErrorCode.VALIDATION_FAILED],
        [new UnauthorizedException(), ErrorCode.UNAUTHORIZED],
        [new ForbiddenException(), ErrorCode.FORBIDDEN],
        [new NotFoundException('Cannot GET /x'), ErrorCode.RESOURCE_NOT_FOUND],
        [new HttpException('dup', HttpStatus.CONFLICT), ErrorCode.CONFLICT],
        [
            new HttpException('big', HttpStatus.PAYLOAD_TOO_LARGE),
            ErrorCode.PAYLOAD_TOO_LARGE,
        ],
        [
            new HttpException('type', HttpStatus.UNSUPPORTED_MEDIA_TYPE),
            ErrorCode.UNSUPPORTED_MEDIA,
        ],
        [
            new HttpException('slow down', HttpStatus.TOO_MANY_REQUESTS),
            ErrorCode.RATE_LIMITED,
        ],
        [
            new HttpException('teapot', HttpStatus.I_AM_A_TEAPOT),
            ErrorCode.INTERNAL_ERROR,
        ],
    ])('maps a plain %p to %s by status', (exception, code) => {
        const { res, body } = respond(exception);

        expect(res.status).toHaveBeenCalledWith(exception.getStatus());
        expect(body.error.code).toBe(code);
    });

    it('joins array messages from plain exceptions into one string', () => {
        const { body } = respond(
            new BadRequestException([
                'limit must be an integer',
                'offset is too small',
            ]),
        );

        expect(body.error.message).toBe(
            'limit must be an integer; offset is too small',
        );
    });

    it('sanitises RepoError 500s and logs the underlying cause', () => {
        const cause = new Error('connection refused at 10.0.0.5');
        const { res, body } = respond(repoError(cause));

        expect(res.status).toHaveBeenCalledWith(
            HttpStatus.INTERNAL_SERVER_ERROR,
        );
        expect(body).toEqual({
            error: {
                code: ErrorCode.INTERNAL_ERROR,
                message: INTERNAL_ERROR_MESSAGE,
            },
        });
        expect(errorSpy).toHaveBeenCalledWith(
            '500 Failed to create user',
            cause.stack,
        );
    });

    it('maps an unhandled unique violation to CONFLICT', () => {
        const { res, body } = respond(
            repoError(
                new Prisma.PrismaClientKnownRequestError('dup', {
                    code: UNIQUE_VIOLATION,
                    clientVersion: 'test',
                }),
            ),
        );

        expect(res.status).toHaveBeenCalledWith(HttpStatus.CONFLICT);
        expect(body.error).toEqual({
            code: ErrorCode.CONFLICT,
            message: ALREADY_EXISTS_MESSAGE,
        });
    });

    it('maps an unreachable database to SERVICE_UNAVAILABLE and logs it', () => {
        const { res, body } = respond(
            repoError(
                new Prisma.PrismaClientKnownRequestError(
                    "Can't reach database",
                    {
                        code: 'P1001',
                        clientVersion: 'test',
                    },
                ),
            ),
        );

        expect(res.status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
        expect(body.error).toEqual({
            code: ErrorCode.SERVICE_UNAVAILABLE,
            message: SERVICE_UNAVAILABLE_MESSAGE,
        });
        expect(errorSpy).toHaveBeenCalledTimes(1);
    });

    it('catches non-HTTP errors and returns a sanitised INTERNAL_ERROR', () => {
        const { res, body } = respond(new Error('unexpected boom'));

        expect(res.status).toHaveBeenCalledWith(
            HttpStatus.INTERNAL_SERVER_ERROR,
        );
        expect(body).toEqual({
            error: {
                code: ErrorCode.INTERNAL_ERROR,
                message: INTERNAL_ERROR_MESSAGE,
            },
        });
        expect(errorSpy).toHaveBeenCalledTimes(1);
    });
});
