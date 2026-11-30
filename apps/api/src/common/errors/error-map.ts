import { Prisma } from '../../../generated/prisma/client.js';
import { ErrorCode } from '../enums/error-codes.js';
import {
    CONNECTION_ERROR_CODES,
    FOREIGN_KEY_VIOLATION,
    NETWORK_ERROR_CODES,
    RECORD_NOT_FOUND,
    UNIQUE_VIOLATION,
} from '../enums/prisma.js';
import { AppException } from './app.exception.js';
import { RepoError } from './repo.error.js';
import { validationFailed } from './validation.js';

export const ALREADY_EXISTS_MESSAGE = 'This value is already taken.';
export const CODE_IN_USE_MESSAGE =
    'This code is referenced by builds or assets.';
export const NOT_FOUND_MESSAGE = 'The resource was not found.';
export const SERVICE_UNAVAILABLE_MESSAGE =
    'The service is temporarily unavailable.';
export const PAYLOAD_TOO_LARGE_MESSAGE = 'The request body is too large.';
export const BODY_NOT_JSON_MESSAGE = 'body must be valid JSON';

const PARSER_ERROR_PREFIX = 'entity.';
const PARSER_TOO_LARGE = 'entity.too.large';
const CLIENT_ERROR_MIN = 400;
const CLIENT_ERROR_MAX = 499;

/**
 * The body-parser rejection type (`entity.too.large`, `entity.parse.failed`,
 * …), only when it is a 4xx `http-errors` object, so an unrelated object with a
 * `type` field is never taken for one.
 */
const parserErrorType = (error: unknown): string | undefined => {
    if (typeof error !== 'object' || error === null) return undefined;
    if (!('type' in error) || typeof error.type !== 'string') return undefined;
    if (!error.type.startsWith(PARSER_ERROR_PREFIX)) return undefined;
    const status =
        ('status' in error ? error.status : undefined) ??
        ('statusCode' in error ? error.statusCode : undefined);
    return typeof status === 'number' &&
        status >= CLIENT_ERROR_MIN &&
        status <= CLIENT_ERROR_MAX
        ? error.type
        : undefined;
};

export interface CodedMessage {
    code: ErrorCode;
    message: string;
}

/** What a caller wants each repository failure to become; unset entries use the generic code. */
export interface RepoErrorCodes {
    /** Unique violation, e.g. `{ code: ErrorCode.SLUG_TAKEN, message }`. Defaults to CONFLICT. */
    unique?: CodedMessage;
    /** Missing record on update or delete. Defaults to RESOURCE_NOT_FOUND. */
    notFound?: CodedMessage;
}

const codeOf = (value: unknown): string | undefined =>
    typeof value === 'object' &&
    value !== null &&
    'code' in value &&
    typeof value.code === 'string'
        ? value.code
        : undefined;

/**
 * A raw driver error meaning the database is unreachable: its own code, or for
 * an `AggregateError` (one entry per connection attempt), the first entry's.
 */
const hasNetworkCode = (cause: unknown): boolean => {
    const code =
        codeOf(cause) ??
        (cause instanceof AggregateError ? codeOf(cause.errors[0]) : undefined);
    return code !== undefined && NETWORK_ERROR_CODES.includes(code);
};

const isConnectionFailure = (error: RepoError): boolean =>
    error.cause instanceof Prisma.PrismaClientInitializationError ||
    CONNECTION_ERROR_CODES.some((code) => error.hasPrismaCode(code)) ||
    hasNetworkCode(error.cause);

const fromCoded = ({ code, message }: CodedMessage, cause: RepoError) =>
    new AppException(code, message, undefined, cause);

/**
 * Turns a body-parser rejection into 413 or 400, and a `RepoError` into the
 * catalogue code it means (Phase 7 §8). Anything else,
 * including repository failures with no catalogue meaning, comes back unchanged and
 * the filter answers INTERNAL_ERROR.
 */
export const toAppException = (
    error: unknown,
    codes: RepoErrorCodes = {},
): unknown => {
    const parserType = parserErrorType(error);
    if (parserType === PARSER_TOO_LARGE)
        return new AppException(
            ErrorCode.PAYLOAD_TOO_LARGE,
            PAYLOAD_TOO_LARGE_MESSAGE,
        );
    if (parserType)
        return validationFailed([
            { path: 'body', rule: 'isJson', message: BODY_NOT_JSON_MESSAGE },
        ]);
    if (!(error instanceof RepoError)) return error;

    if (error.hasPrismaCode(UNIQUE_VIOLATION))
        return fromCoded(
            codes.unique ?? {
                code: ErrorCode.CONFLICT,
                message: ALREADY_EXISTS_MESSAGE,
            },
            error,
        );
    if (error.hasPrismaCode(FOREIGN_KEY_VIOLATION))
        return fromCoded(
            { code: ErrorCode.CODE_IN_USE, message: CODE_IN_USE_MESSAGE },
            error,
        );
    if (error.hasPrismaCode(RECORD_NOT_FOUND))
        return fromCoded(
            codes.notFound ?? {
                code: ErrorCode.RESOURCE_NOT_FOUND,
                message: NOT_FOUND_MESSAGE,
            },
            error,
        );
    if (isConnectionFailure(error))
        return fromCoded(
            {
                code: ErrorCode.SERVICE_UNAVAILABLE,
                message: SERVICE_UNAVAILABLE_MESSAGE,
            },
            error,
        );
    return error;
};

/** `.catch()` handler for services: `repo.create(...).catch(rethrowRepoError({ unique }))`. */
export const rethrowRepoError =
    (codes: RepoErrorCodes = {}) =>
    (error: unknown): never => {
        throw toAppException(error, codes);
    };
