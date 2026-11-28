import { HttpException } from '@nestjs/common';
import { ERROR_STATUS, ErrorCode } from '../enums/error-codes.js';

/** Code-specific context, e.g. `{ fields }` for VALIDATION_FAILED or `{ codes }` for OPTION_NOT_AVAILABLE. */
export type ErrorDetails = Record<string, unknown>;

export interface ErrorBody {
    code: ErrorCode;
    message: string;
    details?: ErrorDetails;
}

/** The error envelope every failed response carries (Phase 4 §1). */
export interface ErrorEnvelope {
    error: ErrorBody;
}

/** A catalogue error. The HTTP status comes from the code, so callers never pick one. */
export class AppException extends HttpException {
    readonly code: ErrorCode;
    readonly details?: ErrorDetails;

    constructor(
        code: ErrorCode,
        message: string,
        details?: ErrorDetails,
        cause?: unknown,
    ) {
        const body: ErrorEnvelope = {
            error: details ? { code, message, details } : { code, message },
        };
        super(body, ERROR_STATUS[code], { cause });
        // HttpException only reads a top-level `message`; ours sits inside `error`.
        this.message = message;
        this.code = code;
        this.details = details;
    }
}
