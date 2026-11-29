import { GUARDS_METADATA } from '@nestjs/common/constants';
import type { ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { ThrottlerException } from '@nestjs/throttler';
import type { CacheService } from '../cache/cache.service.js';
import { RedisThrottlerStorage } from '../cache/throttler.storage.js';
import { RATE_LIMIT_POLICIES, RateLimitPolicy } from '../enums/rate-limits.js';
import {
    ADMIN_RATE_LIMIT_NEEDS_AUTH,
    AdminRateLimitGuard,
} from './admin-rate-limit.guard.js';
import { RateLimit } from './rate-limit.decorator.js';
import { RateLimitGuard } from './rate-limit.guard.js';

class Routes {
    @RateLimit(RateLimitPolicy.ASSET_UPLOAD_TOKEN)
    uploadToken(this: void): void {}

    @RateLimit(RateLimitPolicy.CONFIGURATOR_VALIDATE)
    validate(this: void): void {}
}

const UPLOAD = RATE_LIMIT_POLICIES[RateLimitPolicy.ASSET_UPLOAD_TOKEN];
const IP = '203.0.113.7';

type Guard = typeof RateLimitGuard | typeof AdminRateLimitGuard;
type Method = 'uploadToken' | 'validate';

const setup = (Kind: Guard, redis: unknown = null) => {
    const cache = { getRedisClient: () => redis } as unknown as CacheService;
    const config = {
        get: (key: string) =>
            key === 'TRUSTED_IP_HEADER' ? 'X-Real-IP' : undefined,
    } as unknown as ConfigService;
    const guard = new Kind(
        { throttlers: [{ name: 'default', ttl: 60_000, limit: 1000 }] },
        new RedisThrottlerStorage(cache),
        new Reflector(),
        config,
    );
    const ready = guard.onModuleInit();
    let lastSetHeader = jest.fn();

    const run = async (method: Method, adminId?: string) => {
        await ready;
        const req = {
            headers: { 'x-real-ip': IP },
            socket: { remoteAddress: IP },
            ...(adminId && { user: { id: adminId } }),
        };
        lastSetHeader = jest.fn();
        const res = { header: jest.fn(), setHeader: lastSetHeader };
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

    const exhaust = async (method: Method, count: number, adminId?: string) => {
        for (let i = 0; i < count; i++) {
            await expect(run(method, adminId)).resolves.toBe(true);
        }
        return run(method, adminId);
    };

    return { run, exhaust, setHeader: () => lastSetHeader };
};

describe('AdminRateLimitGuard (S-19 ADMIN subject)', () => {
    it('@RateLimit attaches it to ADMIN policies only', () => {
        const guardsOf = (method: Method): unknown =>
            Reflect.getMetadata(GUARDS_METADATA, Routes.prototype[method]);
        expect(guardsOf('uploadToken')).toEqual([AdminRateLimitGuard]);
        expect(guardsOf('validate')).toBeUndefined();
    });

    it('blocks the 61st E-33 call in the window for one admin, with headers', async () => {
        const { exhaust, setHeader } = setup(AdminRateLimitGuard);
        await expect(
            exhaust('uploadToken', UPLOAD.limit, 'admin-a'),
        ).rejects.toBeInstanceOf(ThrottlerException);
        expect(setHeader()).toHaveBeenCalledWith(
            'X-RateLimit-Limit',
            String(UPLOAD.limit),
        );
        expect(setHeader()).toHaveBeenCalledWith('X-RateLimit-Remaining', '0');
    });

    it('counts two admins behind one IP apart', async () => {
        const { exhaust, run } = setup(AdminRateLimitGuard);
        await expect(
            exhaust('uploadToken', UPLOAD.limit, 'admin-a'),
        ).rejects.toBeInstanceOf(ThrottlerException);
        await expect(run('uploadToken', 'admin-b')).resolves.toBe(true);
    });

    it('ignores routes whose policy does not count ADMIN', async () => {
        const { exhaust } = setup(AdminRateLimitGuard);
        const VALIDATE =
            RATE_LIMIT_POLICIES[RateLimitPolicy.CONFIGURATOR_VALIDATE];
        await expect(
            exhaust('validate', VALIDATE.limit, 'admin-a'),
        ).resolves.toBe(true);
    });

    it('refuses to run before authentication', async () => {
        await expect(
            setup(AdminRateLimitGuard).run('uploadToken'),
        ).rejects.toThrow(ADMIN_RATE_LIMIT_NEEDS_AUTH);
    });

    it('fails open when the store is down (E-33 policy)', async () => {
        const failing = {
            eval: () => Promise.reject(new Error('ECONNREFUSED')),
        };
        await expect(
            setup(AdminRateLimitGuard, failing).run('uploadToken', 'admin-a'),
        ).resolves.toBe(true);
    });

    it('the global guard leaves ADMIN-only policies alone, so no IP count', async () => {
        const { exhaust } = setup(RateLimitGuard);
        await expect(exhaust('uploadToken', UPLOAD.limit)).resolves.toBe(true);
    });
});
