import { HttpStatus } from '@nestjs/common';
import { ErrorCode } from '../enums/error-codes.js';
import { AppException } from './app.exception.js';
import { RepoError } from './repo.error.js';
import {
    BODY_NOT_JSON_MESSAGE,
    PAYLOAD_TOO_LARGE_MESSAGE,
    toAppException,
} from './error-map.js';

/** The shape body-parser rejects with (an `http-errors` object). */
const parserError = (type: string, status: number) =>
    Object.assign(new Error(type), { type, status, statusCode: status });

describe('toAppException: body-parser rejections', () => {
    it('maps entity.too.large to 413 PAYLOAD_TOO_LARGE', () => {
        const mapped = toAppException(
            parserError('entity.too.large', HttpStatus.PAYLOAD_TOO_LARGE),
        );
        expect(mapped).toBeInstanceOf(AppException);
        expect(mapped).toMatchObject({
            code: ErrorCode.PAYLOAD_TOO_LARGE,
            message: PAYLOAD_TOO_LARGE_MESSAGE,
        });
    });

    it.each(['entity.parse.failed', 'entity.verify.failed'])(
        'maps %s to 400 VALIDATION_FAILED on body',
        (type) => {
            const mapped = toAppException(
                parserError(type, HttpStatus.BAD_REQUEST),
            );
            expect(mapped).toMatchObject({
                code: ErrorCode.VALIDATION_FAILED,
                details: {
                    fields: [
                        {
                            path: 'body',
                            rule: 'isJson',
                            message: BODY_NOT_JSON_MESSAGE,
                        },
                    ],
                },
            });
        },
    );

    it('reads statusCode when status is absent', () => {
        const error = Object.assign(new Error('x'), {
            type: 'entity.too.large',
            statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
        });
        expect(toAppException(error)).toMatchObject({
            code: ErrorCode.PAYLOAD_TOO_LARGE,
        });
    });

    it.each([
        ['no 4xx status', { type: 'entity.too.large' }],
        ['a 5xx status', { type: 'entity.parse.failed', status: 500 }],
        ['another type', { type: 'charset.unsupported', status: 415 }],
        ['a non-string type', { type: 7, status: 400 }],
    ])('passes an object with %s through unchanged', (_label, fields) => {
        const error = Object.assign(new Error('x'), fields);
        expect(toAppException(error)).toBe(error);
    });

    it('passes a plain Error through unchanged', () => {
        const error = new Error('boom');
        expect(toAppException(error)).toBe(error);
    });
});

describe('toAppException: database unreachable (Q-ER-04)', () => {
    const repoError = (cause: unknown) =>
        new RepoError('query failed', HttpStatus.INTERNAL_SERVER_ERROR, cause);
    const network = (code: string) => Object.assign(new Error(code), { code });

    it.each(['ECONNREFUSED', 'ETIMEDOUT', '57P01', '57P03'])(
        'maps a raw driver error with %s to 503 SERVICE_UNAVAILABLE',
        (code) => {
            expect(toAppException(repoError(network(code)))).toMatchObject({
                code: ErrorCode.SERVICE_UNAVAILABLE,
            });
        },
    );

    it('reads the first attempt of an AggregateError without its own code', () => {
        const cause = new AggregateError([network('ECONNRESET')], 'connect');
        expect(toAppException(repoError(cause))).toMatchObject({
            code: ErrorCode.SERVICE_UNAVAILABLE,
        });
    });

    it.each([
        ['an unrelated code', network('23505')],
        ['no code', new Error('x')],
        [
            'an AggregateError of unrelated errors',
            new AggregateError([new Error('x')]),
        ],
    ])('leaves a cause with %s unchanged', (_label, cause) => {
        const error = repoError(cause);
        expect(toAppException(error)).toBe(error);
    });
});
