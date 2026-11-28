import { Prisma } from '../../../generated/prisma/client.js';
import { ErrorCode } from '../enums/error-codes.js';
import {
    CONNECTION_ERROR_CODES,
    FOREIGN_KEY_VIOLATION,
    RECORD_NOT_FOUND,
    UNIQUE_VIOLATION,
} from '../enums/prisma.js';
import { AppException } from './app.exception.js';
import { RepoError } from './repo.error.js';

export const ALREADY_EXISTS_MESSAGE = 'This value is already taken.';
export const CODE_IN_USE_MESSAGE =
    'This code is referenced by builds or assets.';
export const NOT_FOUND_MESSAGE = 'The resource was not found.';
export const SERVICE_UNAVAILABLE_MESSAGE =
    'The service is temporarily unavailable.';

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

const isConnectionFailure = (error: RepoError): boolean =>
    error.cause instanceof Prisma.PrismaClientInitializationError ||
    CONNECTION_ERROR_CODES.some((code) => error.hasPrismaCode(code));

const fromCoded = ({ code, message }: CodedMessage, cause: RepoError) =>
    new AppException(code, message, undefined, cause);

/**
 * Turns a `RepoError` into the catalogue code it means (Phase 7 §8). Anything else,
 * including repository failures with no catalogue meaning, comes back unchanged and
 * the filter answers INTERNAL_ERROR.
 */
export const toAppException = (
    error: unknown,
    codes: RepoErrorCodes = {},
): unknown => {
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
