import {
    Controller,
    ForbiddenException,
    Get,
    Param,
    UseGuards,
} from '@nestjs/common';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import { AppException } from '../../src/common/errors/app.exception.js';
import { uuidPipe } from '../../src/common/pipes/uuid.pipe.js';
import { JwtAuthGuard } from '../../src/common/security/index.js';

export const ERROR_PROBE_PATH = 'error-probe';
export const TAKEN_MESSAGE = 'This slug is already taken.';
export const LEAKY_MESSAGE = 'relation "build" does not exist at 10.0.0.5:5432';
export const DEGRADED_DETAILS = { status: 'degraded', checks: { db: 'down' } };

/** Test-only routes that fail on purpose, one per error family (Q-ER-01). */
@Controller(ERROR_PROBE_PATH)
export class ErrorProbeController {
    @Get('items/:id')
    item(@Param('id', uuidPipe) id: string) {
        return { id };
    }

    @Get('guarded')
    @UseGuards(JwtAuthGuard)
    guarded() {
        return { ok: true };
    }

    @Get('forbidden')
    forbidden() {
        throw new ForbiddenException();
    }

    @Get('taken')
    taken() {
        throw new AppException(ErrorCode.SLUG_TAKEN, TAKEN_MESSAGE);
    }

    @Get('boom')
    boom() {
        throw new Error(LEAKY_MESSAGE);
    }

    @Get('degraded')
    degraded() {
        throw new AppException(
            ErrorCode.SERVICE_UNAVAILABLE,
            'The service is degraded.',
            DEGRADED_DETAILS,
        );
    }
}
