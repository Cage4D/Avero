import type { ValidationError } from 'class-validator';
import { ErrorCode } from '../enums/error-codes.js';
import { AppException } from './app.exception.js';

export const VALIDATION_FAILED_MESSAGE = 'The request is invalid.';

/** One failed rule on one field. `path` is dotted for nested values (`trims.0.code`). */
export interface ValidationField {
    path: string;
    rule: string;
    message: string;
}

const flatten = (errors: ValidationError[], parent = ''): ValidationField[] =>
    errors.flatMap((error) => {
        const path = parent ? `${parent}.${error.property}` : error.property;
        const own = Object.entries(error.constraints ?? {}).map(
            ([rule, message]) => ({ path, rule, message }),
        );
        return [...own, ...flatten(error.children ?? [], path)];
    });

export const validationFailed = (fields: ValidationField[]): AppException =>
    new AppException(ErrorCode.VALIDATION_FAILED, VALIDATION_FAILED_MESSAGE, {
        fields,
    });

/** `ValidationPipe` exceptionFactory: every failed rule, unknown fields included (BR-41). */
export const validationException = (errors: ValidationError[]): AppException =>
    validationFailed(flatten(errors));

/** A keyset cursor that fails its signature or format check (Phase 4 §1 paging). */
export const invalidCursor = (): AppException =>
    validationFailed([
        { path: 'cursor', rule: 'isCursor', message: 'cursor is invalid' },
    ]);
