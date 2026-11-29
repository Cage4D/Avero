import { UNKNOWN_REFERENCE } from '../../../common/enums/catalogue-admin.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import {
    ALREADY_EXISTS_MESSAGE,
    NOT_FOUND_MESSAGE,
    type RepoErrorCodes,
} from '../../../common/errors/error-map.js';
import {
    AppException,
    type ErrorDetails,
} from '../../../common/errors/app.exception.js';
import { validationFailed } from '../../../common/errors/validation.js';

export const notFound = () =>
    new AppException(ErrorCode.RESOURCE_NOT_FOUND, NOT_FOUND_MESSAGE);

/** INV-07 and delete guards. `details` says what holds the code. */
export const codeInUse = (message: string, details?: ErrorDetails) =>
    new AppException(ErrorCode.CODE_IN_USE, message, details);

/** A code in the body that names no record, e.g. an unknown `modelCode`. */
export const unknownReference = (path: string) =>
    validationFailed([{ path, rule: 'exists', message: UNKNOWN_REFERENCE }]);

/** Unique violations on catalogue codes are CODE_TAKEN (Phase 4 §9). */
export const CODE_TAKEN: RepoErrorCodes = {
    unique: { code: ErrorCode.CODE_TAKEN, message: ALREADY_EXISTS_MESSAGE },
};
