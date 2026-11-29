import { Injectable } from '@nestjs/common';
import type { ThrottlerRequest } from '@nestjs/throttler';
import type { RequestWithUser } from '../interfaces/req.js';
import {
    RateLimitSubject,
    type RateLimitPolicy,
} from '../enums/rate-limits.js';
import { countsSubject } from '../../lib/rate-limit-policy.js';
import { adminSubjectKey } from '../../lib/rate-limit-subjects.js';
import { RateLimitGuard } from './rate-limit.guard.js';

export const ADMIN_RATE_LIMIT_NEEDS_AUTH =
    'AdminRateLimitGuard ran without an authenticated admin; it must follow JwtAuthGuard';

/**
 * S-19 ADMIN subject: counts the verified admin id, so two admins behind one
 * IP are counted apart. `@RateLimit` attaches it at method level, which runs
 * after the controller's JwtAuthGuard has set `req.user`. Store outages,
 * headers and firewall mode behave as in `RateLimitGuard`.
 */
@Injectable()
export class AdminRateLimitGuard extends RateLimitGuard {
    protected override countSubjects(
        request: ThrottlerRequest,
        policy: RateLimitPolicy | undefined,
    ): Promise<boolean> {
        if (!countsSubject(policy, RateLimitSubject.ADMIN)) {
            return Promise.resolve(true);
        }
        const { user } = request.context
            .switchToHttp()
            .getRequest<Partial<RequestWithUser>>();
        if (!user) throw new Error(ADMIN_RATE_LIMIT_NEEDS_AUTH);
        return this.count(request, adminSubjectKey(user.id));
    }
}
