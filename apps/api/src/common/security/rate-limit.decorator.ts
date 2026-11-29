import { applyDecorators, SetMetadata, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
    RATE_LIMIT_POLICIES,
    RATE_LIMIT_POLICY_METADATA,
    RateLimitPolicy,
    RateLimitSubject,
} from '../enums/rate-limits.js';
import { countsSubject } from '../../lib/rate-limit-policy.js';
import { AdminRateLimitGuard } from './admin-rate-limit.guard.js';

/**
 * Applies a named S-19 policy to a route: its limit and window replace the
 * global default, and `RateLimitGuard` reads the policy for its fail mode.
 * A policy counting the ADMIN subject also gets `AdminRateLimitGuard`, which
 * runs after the controller's auth guards.
 */
export const RateLimit = (policy: RateLimitPolicy) => {
    const { limit, ttlMs } = RATE_LIMIT_POLICIES[policy];
    return applyDecorators(
        Throttle({ default: { limit, ttl: ttlMs } }),
        SetMetadata(RATE_LIMIT_POLICY_METADATA, policy),
        ...(countsSubject(policy, RateLimitSubject.ADMIN)
            ? [UseGuards(AdminRateLimitGuard)]
            : []),
    );
};
