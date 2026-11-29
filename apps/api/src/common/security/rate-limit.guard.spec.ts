import { HttpStatus, type ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { ThrottlerException } from '@nestjs/throttler';
import type { CacheService } from '../cache/cache.service.js';
import { RedisThrottlerStorage } from '../cache/throttler.storage.js';
import { AppException } from '../errors/app.exception.js';
import { ErrorCode } from '../enums/error-codes.js';
import {
    RATE_LIMIT_POLICIES,
    RATE_LIMIT_STORE_TIMEOUT_MS,
    RateLimitMode,
    RateLimitPolicy,
} from '../enums/rate-limits.js';
import { RateLimit } from './rate-limit.decorator.js';
import { RateLimitGuard } from './rate-limit.guard.js';

class Routes {
    @RateLimit(RateLimitPolicy.CONFIGURATOR_VALIDATE)
    validate(this: void): void {}

    @RateLimit(RateLimitPolicy.ADMIN_LOGIN)
    login(this: void): void {}
}

const VALIDATE = RATE_LIMIT_POLICIES[RateLimitPolicy.CONFIGURATOR_VALIDATE];
const LOGIN = RATE_LIMIT_POLICIES[RateLimitPolicy.ADMIN_LOGIN];

interface Call {
    headers?: Record<string, string>;
    body?: unknown;
    socket?: string;
}

const setup = (env: Record<string, string> = {}, redis: unknown = null) => {
    const cache = { getRedisClient: () => redis } as unknown as CacheService;
    const config = {
        get: (key: string) => env[key],
    } as unknown as ConfigService;
    const guard = new RateLimitGuard(
        { throttlers: [{ name: 'default', ttl: 60_000, limit: 1000 }] },
        new RedisThrottlerStorage(cache),
        new Reflector(),
        config,
    );
    const ready = guard.onModuleInit();
    const responses: { setHeader: jest.Mock }[] = [];

    const run = async (
        method: 'validate' | 'login',
        { headers = {}, body, socket = '10.0.0.1' }: Call = {},
    ) => {
        await ready;
        const req = { headers, body, socket: { remoteAddress: socket } };
        const res = { header: jest.fn(), setHeader: jest.fn() };
        responses.push(res);
        const context = {
            getType: () => 'http',
            getHandler: () => Routes.prototype[method],
            getClass: () => Routes,
            switchToHttp: () => ({
                getRequest: () => req,
                getResponse: () => res,
            }),
        } as unknown as ExecutionContext;
        return guard.canActivate(context);
    };

    /** Runs `count` allowed calls, then returns the outcome of one more. */
    const exhaust = async (
        method: 'validate' | 'login',
        count: number,
        call: (i: number) => Call,
    ) => {
        for (let i = 0; i < count; i++) {
            await expect(run(method, call(i))).resolves.toBe(true);
        }
        return run(method, call(count));
    };

    return { run, exhaust, lastResponse: () => responses.at(-1) };
};

describe('RateLimitGuard', () => {
    const TRUSTED = { TRUSTED_IP_HEADER: 'X-Real-IP' };

    describe('trusted IP (Q-SE-05)', () => {
        it('counts the trusted header and ignores spoofed X-Forwarded-For', async () => {
            const { exhaust } = setup(TRUSTED);
            await expect(
                exhaust('validate', VALIDATE.limit, (i) => ({
                    headers: {
                        'x-real-ip': '203.0.113.7',
                        'x-forwarded-for': `198.51.100.${i}`,
                    },
                })),
            ).rejects.toBeInstanceOf(ThrottlerException);
        });

        it('gives the 429 the X-RateLimit-* headers of the blocking window', async () => {
            const { exhaust, lastResponse } = setup(TRUSTED);
            await expect(
                exhaust('validate', VALIDATE.limit, () => ({
                    headers: { 'x-real-ip': '203.0.113.7' },
                })),
            ).rejects.toBeInstanceOf(ThrottlerException);
            const set = lastResponse()?.setHeader;
            expect(set).toHaveBeenCalledWith(
                'X-RateLimit-Limit',
                String(VALIDATE.limit),
            );
            expect(set).toHaveBeenCalledWith('X-RateLimit-Remaining', '0');
            expect(set).toHaveBeenCalledWith(
                'X-RateLimit-Reset',
                expect.stringMatching(/^[1-9]\d*$/),
            );
        });

        it('keeps separate counts for separate trusted IPs', async () => {
            const { exhaust, run } = setup(TRUSTED);
            await expect(
                exhaust('validate', VALIDATE.limit, () => ({
                    headers: { 'x-real-ip': '203.0.113.7' },
                })),
            ).rejects.toBeInstanceOf(ThrottlerException);
            await expect(
                run('validate', { headers: { 'x-real-ip': '203.0.113.8' } }),
            ).resolves.toBe(true);
        });

        it('counts the socket address when no header is configured', async () => {
            const { exhaust } = setup();
            await expect(
                exhaust('validate', VALIDATE.limit, (i) => ({
                    headers: { 'x-real-ip': `203.0.113.${i}` },
                })),
            ).rejects.toBeInstanceOf(ThrottlerException);
        });

        it('falls back to the socket address when the header is missing', async () => {
            const { exhaust } = setup(TRUSTED);
            await expect(
                exhaust('validate', VALIDATE.limit, () => ({})),
            ).rejects.toBeInstanceOf(ThrottlerException);
        });
    });

    describe('email subject (E-12)', () => {
        const ip = (i: number) => ({ 'x-real-ip': `203.0.113.${i}` });

        it('limits one email across many IPs', async () => {
            const { exhaust } = setup(TRUSTED);
            await expect(
                exhaust('login', LOGIN.limit, (i) => ({
                    headers: ip(i),
                    body: {
                        email:
                            i % 2
                                ? 'Admin@avero.example'
                                : 'admin@avero.example ',
                    },
                })),
            ).rejects.toBeInstanceOf(ThrottlerException);
        });

        it('limits one IP across many emails', async () => {
            const { exhaust } = setup(TRUSTED);
            await expect(
                exhaust('login', LOGIN.limit, (i) => ({
                    headers: ip(1),
                    body: { email: `admin${i}@avero.example` },
                })),
            ).rejects.toBeInstanceOf(ThrottlerException);
        });

        it('counts a request without a valid email against its IP only', async () => {
            const { exhaust, run } = setup(TRUSTED);
            await expect(
                exhaust('login', LOGIN.limit, () => ({
                    headers: ip(1),
                    body: { email: 'not-an-email' },
                })),
            ).rejects.toBeInstanceOf(ThrottlerException);
            await expect(
                run('login', {
                    headers: ip(2),
                    body: { email: 'not-an-email' },
                }),
            ).resolves.toBe(true);
        });

        it('does not count an email on a policy without the EMAIL subject', async () => {
            const { exhaust } = setup(TRUSTED);
            await expect(
                exhaust('validate', LOGIN.limit + 1, (i) => ({
                    headers: ip(i),
                    body: { email: 'admin@avero.example' },
                })),
            ).resolves.toBe(true);
        });
    });

    describe('store down (Q-RL-03)', () => {
        const failing = {
            eval: () => Promise.reject(new Error('ECONNREFUSED')),
        };
        const hanging = { eval: () => new Promise(() => undefined) };

        afterEach(() => jest.useRealTimers());

        it('fails open for E-09', async () => {
            await expect(setup(TRUSTED, failing).run('validate')).resolves.toBe(
                true,
            );
        });

        it('fails closed for E-12 with SERVICE_UNAVAILABLE', async () => {
            const error = await setup(TRUSTED, failing)
                .run('login', { body: { email: 'admin@avero.example' } })
                .catch((e: unknown) => e);
            expect(error).toBeInstanceOf(AppException);
            expect(error).toMatchObject({
                code: ErrorCode.SERVICE_UNAVAILABLE,
            });
            expect((error as AppException).getStatus()).toBe(
                HttpStatus.SERVICE_UNAVAILABLE,
            );
        });

        it('treats a store call slower than the timeout as down', async () => {
            jest.useFakeTimers();
            const result = setup(TRUSTED, hanging).run('validate');
            await jest.advanceTimersByTimeAsync(RATE_LIMIT_STORE_TIMEOUT_MS);
            await expect(result).resolves.toBe(true);
        });

        it('rethrows errors that are not about the store', async () => {
            const broken = {
                eval: () => {
                    throw new TypeError('bug');
                },
            };
            await expect(
                setup(TRUSTED, broken).run('validate'),
            ).rejects.toBeInstanceOf(TypeError);
        });
    });

    it('does nothing in firewall mode (OD-01)', async () => {
        const failing = { eval: jest.fn() };
        const { run } = setup(
            { ...TRUSTED, RATE_LIMIT_MODE: RateLimitMode.FIREWALL },
            failing,
        );
        for (let i = 0; i <= VALIDATE.limit; i++) {
            await expect(run('validate')).resolves.toBe(true);
        }
        expect(failing.eval).not.toHaveBeenCalled();
    });
});
