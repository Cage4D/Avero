import type { ConfigService } from '@nestjs/config';
import type { ReadinessService } from '../observability/readiness.service.js';
import { CacheService } from './cache.service.js';

const createMemoryCache = () => {
    const config = {
        get: jest.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;
    const register = jest.fn();
    const readiness = { register } as unknown as ReadinessService;
    return { cache: new CacheService(config, readiness), register };
};

describe('CacheService (in-memory fallback)', () => {
    it('stores and retrieves JSON values until TTL expires', async () => {
        jest.useFakeTimers({ now: new Date('2026-01-01T00:00:00.000Z') });
        try {
            const { cache, register } = createMemoryCache();

            expect(register).not.toHaveBeenCalled();
            expect(await cache.getJson('missing')).toBeNull();

            await cache.setJson('stats:1', { total: 42 }, 10);
            expect(await cache.getJson<{ total: number }>('stats:1')).toEqual({
                total: 42,
            });

            jest.advanceTimersByTime(10_001);
            expect(await cache.getJson('stats:1')).toBeNull();
        } finally {
            jest.useRealTimers();
        }
    });
});

describe('CacheService shutdown', () => {
    const createRedisCache = () => {
        const config = {
            get: jest.fn().mockReturnValue('redis://127.0.0.1:1'),
        } as unknown as ConfigService;
        const readiness = {
            register: jest.fn(),
        } as unknown as ReadinessService;
        return new CacheService(config, readiness);
    };

    it('drops the socket instead of waiting on QUIT when Redis is down', async () => {
        const cache = createRedisCache();
        const redis = cache.getRedisClient();
        if (!redis) throw new Error('expected a Redis client');
        const quit = jest.spyOn(redis, 'quit');
        const disconnect = jest.spyOn(redis, 'disconnect');

        await cache.onModuleDestroy();

        expect(quit).not.toHaveBeenCalled();
        expect(disconnect).toHaveBeenCalled();
    });
});
