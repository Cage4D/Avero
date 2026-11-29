import {
    RATE_LIMIT_POLICIES,
    RateLimitFailMode,
    type RateLimitPolicy,
    type RateLimitSubject,
} from '../common/enums/rate-limits.js';

/** Routes without a policy are reads, so they fail open (S-19). */
export const failModeOf = (
    policy: RateLimitPolicy | undefined,
): RateLimitFailMode =>
    policy ? RATE_LIMIT_POLICIES[policy].failMode : RateLimitFailMode.OPEN;

/** Whether the route's policy counts this subject. */
export const countsSubject = (
    policy: RateLimitPolicy | undefined,
    subject: RateLimitSubject,
): boolean =>
    policy !== undefined &&
    RATE_LIMIT_POLICIES[policy].subjects.includes(subject);
