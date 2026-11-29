import { Injectable } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import type { ThrottlerStorageRecord } from '@nestjs/throttler/dist/throttler-storage-record.interface';
import { CacheService } from './cache.service.js';
import { RateLimitStoreUnavailableError } from '../errors/rate-limit-store.error.js';
import {
    RATE_LIMIT_STORE_TIMED_OUT,
    RATE_LIMIT_STORE_TIMEOUT_MS,
} from '../enums/rate-limits.js';

const INCREMENT_SCRIPT = `
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local pttl = redis.call('PTTL', KEYS[1])
if pttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  pttl = tonumber(ARGV[1])
end
return {hits, pttl}
`;

interface WindowEntry {
    hits: number;
    expiresAt: number;
}

@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
    private readonly memory = new Map<string, WindowEntry>();

    constructor(private readonly cache: CacheService) {}

    async increment(
        key: string,
        ttl: number,
        limit: number,
        blockDuration: number,
        throttlerName: string,
    ): Promise<ThrottlerStorageRecord> {
        const storageKey = `throttle:${throttlerName}:${key}`;
        const redis = this.cache.getRedisClient();

        if (redis) {
            const [hits, pttl] = await this.withTimeout(
                redis.eval(INCREMENT_SCRIPT, 1, storageKey, ttl) as Promise<
                    [number, number]
                >,
            );
            return this.toRecord(hits, pttl, limit, blockDuration);
        }

        const now = Date.now();
        const existing = this.memory.get(storageKey);
        const entry =
            existing && existing.expiresAt > now
                ? { hits: existing.hits + 1, expiresAt: existing.expiresAt }
                : { hits: 1, expiresAt: now + ttl };

        this.memory.set(storageKey, entry);
        return this.toRecord(
            entry.hits,
            Math.max(1, entry.expiresAt - now),
            limit,
            blockDuration,
        );
    }

    /** I-09: a store call that errors or outlasts the timeout means the store is down. */
    private async withTimeout<T>(call: Promise<T>): Promise<T> {
        let timer: NodeJS.Timeout | undefined;
        const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(
                () => reject(new Error(RATE_LIMIT_STORE_TIMED_OUT)),
                RATE_LIMIT_STORE_TIMEOUT_MS,
            );
        });
        try {
            return await Promise.race([call, timeout]);
        } catch (error) {
            throw new RateLimitStoreUnavailableError(error);
        } finally {
            clearTimeout(timer);
        }
    }

    private toRecord(
        totalHits: number,
        pttlMs: number,
        limit: number,
        blockDuration: number,
    ): ThrottlerStorageRecord {
        const timeToExpire = Math.ceil(pttlMs / 1000);
        const isBlocked = totalHits > limit;
        const blockMs = blockDuration > 0 ? blockDuration : pttlMs;
        return {
            totalHits,
            timeToExpire,
            isBlocked,
            timeToBlockExpire: isBlocked ? Math.ceil(blockMs / 1000) : 0,
        };
    }
}
