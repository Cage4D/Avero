import { RATE_LIMIT_RESPONSE_HEADERS } from '../common/enums/rate-limits.js';

const [, LIMIT, REMAINING, RESET] = RATE_LIMIT_RESPONSE_HEADERS;

/** The window that blocked a request, as the throttler reports it. */
export interface BlockedWindow {
    limit: number;
    /** Seconds until the block lifts. */
    timeToBlockExpire: number;
}

/**
 * X-RateLimit-* headers for a 429. The throttler sets only Retry-After when
 * it blocks, so the limit, remaining and reset are filled in from the window
 * that blocked (S-19, Q-SE-04).
 */
export const blockedRateLimitHeaders = ({
    limit,
    timeToBlockExpire,
}: BlockedWindow): Record<string, string> => ({
    [LIMIT]: String(limit),
    [REMAINING]: '0',
    [RESET]: String(timeToBlockExpire),
});
