import { ExecutionContext, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import {
    InjectThrottlerOptions,
    InjectThrottlerStorage,
    ThrottlerGuard,
    type ThrottlerLimitDetail,
    type ThrottlerModuleOptions,
    type ThrottlerRequest,
    type ThrottlerStorage,
} from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { RateLimitStoreUnavailableError } from '../errors/rate-limit-store.error.js';
import {
    RATE_LIMIT_POLICY_METADATA,
    RateLimitMode,
    RateLimitSubject,
    type RateLimitPolicy,
} from '../enums/rate-limits.js';
import { blockedRateLimitHeaders } from '../../lib/rate-limit-headers.js';
import { countsSubject } from '../../lib/rate-limit-policy.js';
import { emailSubjectKey, trustedIp } from '../../lib/rate-limit-subjects.js';
import { loadTestBypass } from '../../lib/load-test-bypass.js';
import { whenStoreDown } from './rate-limit-outage.js';

const UNKNOWN_CLIENT = 'unknown';

/**
 * S-19 on top of `@nestjs/throttler`:
 * - counts the platform's trusted IP header (`TRUSTED_IP_HEADER`), never a
 *   client-supplied one; without it, the socket address;
 * - also counts the body email, hashed, when the policy declares EMAIL (E-12);
 * - skips the IP when the policy does not count it: ADMIN-only policies are
 *   counted after authentication by `AdminRateLimitGuard`;
 * - gives a 429 the X-RateLimit-* headers of the window that blocked it;
 * - when the store is down, fails open or closed per the route's policy
 *   (routes without one are reads, so they fail open);
 * - does nothing in `RATE_LIMIT_MODE=firewall` (OD-01, Phase 7 §10), or for
 *   the Q-PF-02 load-test header outside production (lib/load-test-bypass).
 */
@Injectable()
export class RateLimitGuard extends ThrottlerGuard {
    private readonly rateLimitLogger = new Logger(RateLimitGuard.name);
    private readonly trustedHeader?: string;
    private readonly firewallMode: boolean;
    private readonly bypass: ReturnType<typeof loadTestBypass>;

    constructor(
        @InjectThrottlerOptions() options: ThrottlerModuleOptions,
        @InjectThrottlerStorage() storage: ThrottlerStorage,
        reflector: Reflector,
        config: ConfigService,
    ) {
        super(options, storage, reflector);
        this.trustedHeader = config
            .get<string>('TRUSTED_IP_HEADER')
            ?.toLowerCase();
        this.firewallMode =
            config.get<RateLimitMode>('RATE_LIMIT_MODE') ===
            RateLimitMode.FIREWALL;
        this.bypass = loadTestBypass((key) => config.get<string>(key));
        if (this.bypass.enabled) this.rateLimitLogger.warn('Bypass on');
    }

    override canActivate(context: ExecutionContext): Promise<boolean> {
        const { headers } = context.switchToHttp().getRequest<Request>();
        if (this.firewallMode || this.bypass.allows(headers)) {
            return Promise.resolve(true);
        }
        return super.canActivate(context);
    }

    protected override getTracker(req: Request): Promise<string> {
        const fallback = req.socket.remoteAddress ?? UNKNOWN_CLIENT;
        if (!this.trustedHeader) return Promise.resolve(fallback);

        const ip = trustedIp(req.headers, this.trustedHeader);
        if (ip) return Promise.resolve(ip);
        this.rateLimitLogger.warn(
            `Trusted IP header "${this.trustedHeader}" missing; counting the socket address`,
        );
        return Promise.resolve(fallback);
    }

    /** Counts the policy's subjects; a store outage resolves per its fail mode. */
    protected override async handleRequest(
        request: ThrottlerRequest,
    ): Promise<boolean> {
        const policy = this.policyOf(request.context);
        try {
            return await this.countSubjects(request, policy);
        } catch (error) {
            if (!(error instanceof RateLimitStoreUnavailableError)) throw error;
            return whenStoreDown(this.rateLimitLogger, policy, error);
        }
    }

    /**
     * Each subject is counted under its own key; any one over its limit
     * blocks. The IP goes last, so the headers describe the IP window.
     */
    protected async countSubjects(
        request: ThrottlerRequest,
        policy: RateLimitPolicy | undefined,
    ): Promise<boolean> {
        const email = this.emailKey(request.context, policy);
        if (email) await this.count(request, email);
        if (policy && !countsSubject(policy, RateLimitSubject.IP)) return true;
        return super.handleRequest(request);
    }

    /** Counts one request against `tracker` with the throttler's own logic. */
    protected count(request: ThrottlerRequest, tracker: string) {
        return super.handleRequest({
            ...request,
            getTracker: () => Promise.resolve(tracker),
        });
    }

    private policyOf(context: ExecutionContext): RateLimitPolicy | undefined {
        return this.reflector.getAllAndOverride<RateLimitPolicy | undefined>(
            RATE_LIMIT_POLICY_METADATA,
            [context.getHandler(), context.getClass()],
        );
    }

    /** Throttler sets only Retry-After on a block; add the window's X-RateLimit-*. */
    protected override throwThrottlingException(
        context: ExecutionContext,
        detail: ThrottlerLimitDetail,
    ): Promise<void> {
        const res = context.switchToHttp().getResponse<Response>();
        for (const [name, value] of Object.entries(
            blockedRateLimitHeaders(detail),
        )) {
            res.setHeader(name, value);
        }
        return super.throwThrottlingException(context, detail);
    }

    private emailKey(
        context: ExecutionContext,
        policy: RateLimitPolicy | undefined,
    ): string | undefined {
        if (!countsSubject(policy, RateLimitSubject.EMAIL)) return undefined;
        return emailSubjectKey(
            context.switchToHttp().getRequest<Request>().body,
        );
    }
}
