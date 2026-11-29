import type { Logger } from '@nestjs/common';
import { AppException } from '../errors/app.exception.js';
import { SERVICE_UNAVAILABLE_MESSAGE } from '../errors/error-map.js';
import type { RateLimitStoreUnavailableError } from '../errors/rate-limit-store.error.js';
import { ErrorCode } from '../enums/error-codes.js';
import {
    RateLimitFailMode,
    type RateLimitPolicy,
} from '../enums/rate-limits.js';
import { failModeOf } from '../../lib/rate-limit-policy.js';

/**
 * S-19 store outage: a fail-closed route is refused with SERVICE_UNAVAILABLE,
 * anything else is let through with a warning.
 */
export const whenStoreDown = (
    logger: Logger,
    policy: RateLimitPolicy | undefined,
    { reason }: RateLimitStoreUnavailableError,
): boolean => {
    const route = policy ?? 'route';
    if (failModeOf(policy) === RateLimitFailMode.CLOSED) {
        logger.error(
            `Rate-limit store down; refusing ${route} (fail closed): ${reason}`,
        );
        throw new AppException(
            ErrorCode.SERVICE_UNAVAILABLE,
            SERVICE_UNAVAILABLE_MESSAGE,
        );
    }
    logger.warn(
        `Rate-limit store down; allowing ${route} (fail open): ${reason}`,
    );
    return true;
};
