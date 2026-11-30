import type { ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { ThrottlerException } from '@nestjs/throttler';
import type { CacheService } from '../cache/cache.service.js';
import { RedisThrottlerStorage } from '../cache/throttler.storage.js';
import { AppEnv } from '../enums/env.js';
import { LOAD_TEST_BYPASS_HEADER } from '../enums/load-test.js';
import { RATE_LIMIT_POLICIES, RateLimitPolicy } from '../enums/rate-limits.js';
import { RateLimit } from './rate-limit.decorator.js';
import { RateLimitGuard } from './rate-limit.guard.js';

class Routes {
    @RateLimit(RateLimitPolicy.CONFIGURATOR_VALIDATE)
    validate(this: void): void {}
}

const { limit: LIMIT } =
    RATE_LIMIT_POLICIES[RateLimitPolicy.CONFIGURATOR_VALIDATE];
const SECRET = 'k6-staging-bypass-0123456789abcdef';
const IP = { 'x-real-ip': '203.0.113.7' };

/** A guard on E-09's policy, with the env the ConfigService would return. */
const setup = (appEnv: AppEnv, secret?: string) => {
    const env: Record<string, string | undefined> = {
        APP_ENV: appEnv,
        TRUSTED_IP_HEADER: 'x-real-ip',
        LOAD_TEST_BYPASS_SECRET: secret,
    };
    const guard = new RateLimitGuard(
        { throttlers: [{ name: 'default', ttl: 60_000, limit: 1000 }] },
        new RedisThrottlerStorage({
            getRedisClient: () => null,
        } as unknown as CacheService),
        new Reflector(),
        { get: (key: string) => env[key] } as unknown as ConfigService,
    );
    const ready = guard.onModuleInit();
    return async (headers: Record<string, string>) => {
        await ready;
        const res = { header: jest.fn(), setHeader: jest.fn() };
        const context = {
            getType: () => 'http',
            getHandler: () => Routes.prototype.validate,
            getClass: () => Routes,
            switchToHttp: () => ({
                getRequest: () => ({
                    headers,
                    socket: { remoteAddress: '10.0.0.1' },
                }),
                getResponse: () => res,
            }),
        } as unknown as ExecutionContext;
        return guard.canActivate(context);
    };
};

const burst = async (
    run: (h: Record<string, string>) => Promise<boolean>,
    count: number,
    headers: Record<string, string>,
) => {
    for (let i = 0; i < count; i++) {
        await expect(run(headers)).resolves.toBe(true);
    }
};

describe('RateLimitGuard load-test bypass (Q-PF-02)', () => {
    it('staging: the secret header skips the limiter and is not counted', async () => {
        const run = setup(AppEnv.STAGING, SECRET);
        await burst(run, LIMIT + 10, {
            ...IP,
            [LOAD_TEST_BYPASS_HEADER]: SECRET,
        });
        // The bypassed calls left the IP's window untouched.
        await burst(run, LIMIT, IP);
        await expect(run(IP)).rejects.toBeInstanceOf(ThrottlerException);
    });

    it('staging: a wrong secret is counted like any request', async () => {
        const run = setup(AppEnv.STAGING, SECRET);
        const wrong = { ...IP, [LOAD_TEST_BYPASS_HEADER]: `${SECRET}-wrong` };
        await burst(run, LIMIT, wrong);
        await expect(run(wrong)).rejects.toBeInstanceOf(ThrottlerException);
    });

    it('production: the header still gets 429, even if the secret slipped into the env', async () => {
        const run = setup(AppEnv.PRODUCTION, SECRET);
        const withHeader = { ...IP, [LOAD_TEST_BYPASS_HEADER]: SECRET };
        await burst(run, LIMIT, withHeader);
        await expect(run(withHeader)).rejects.toBeInstanceOf(
            ThrottlerException,
        );
    });

    it('no secret configured: the header means nothing', async () => {
        const run = setup(AppEnv.STAGING);
        const withHeader = { ...IP, [LOAD_TEST_BYPASS_HEADER]: SECRET };
        await burst(run, LIMIT, withHeader);
        await expect(run(withHeader)).rejects.toBeInstanceOf(
            ThrottlerException,
        );
    });
});
