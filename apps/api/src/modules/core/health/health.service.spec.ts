import { HttpStatus } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../../../common/database/prisma.service.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import {
    DependencyStatus,
    HEALTH_PING_TIMEOUT_MS,
    HealthStatus,
    UNKNOWN_VERSION,
} from '../../../common/enums/health.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { ReadinessService } from '../../../common/observability/readiness.service.js';
import { HealthService } from './health.service.js';

const SHA = 'fa1eade47b73733d6312d5abfad33ce9e4068081';

const configWith = (env: Record<string, string>): ConfigService =>
    ({ get: (key: string) => env[key] }) as unknown as ConfigService;

const serviceWith = (
    ping: () => Promise<unknown>,
    env: Record<string, string> = { VERCEL_GIT_COMMIT_SHA: SHA },
) => {
    const prisma = { $queryRaw: jest.fn(ping) } as unknown as PrismaService;
    return new HealthService(new ReadinessService(prisma), configWith(env));
};

const degradedOf = async (promise: Promise<unknown>): Promise<AppException> => {
    const error = await promise.then(
        () => undefined,
        (err: unknown) => err,
    );
    expect(error).toBeInstanceOf(AppException);
    return error as AppException;
};

describe('HealthService', () => {
    afterEach(() => {
        jest.useRealTimers();
    });

    it('reports ok when the database answers', async () => {
        const report = await serviceWith(() => Promise.resolve([1])).check();

        expect(report).toEqual({
            status: HealthStatus.OK,
            checks: { database: DependencyStatus.OK },
            version: SHA,
            time: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) as string,
        });
    });

    it('answers 503 SERVICE_UNAVAILABLE when the ping throws', async () => {
        const error = await degradedOf(
            serviceWith(() =>
                Promise.reject(new Error('ECONNREFUSED')),
            ).check(),
        );

        expect(error.getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
        expect(error.code).toBe(ErrorCode.SERVICE_UNAVAILABLE);
        expect(error.details).toMatchObject({
            status: HealthStatus.DEGRADED,
            checks: { database: DependencyStatus.ERROR },
            version: SHA,
        });
    });

    it('answers 503 once the ping takes longer than 1 s', async () => {
        jest.useFakeTimers();
        const pending = degradedOf(
            serviceWith(() => new Promise(() => undefined)).check(),
        );

        await jest.advanceTimersByTimeAsync(HEALTH_PING_TIMEOUT_MS - 1);
        let settled = false;
        void pending.then(() => (settled = true));
        await Promise.resolve();
        expect(settled).toBe(false);

        await jest.advanceTimersByTimeAsync(1);
        const error = await pending;
        expect(error.details).toMatchObject({
            status: HealthStatus.DEGRADED,
            checks: { database: DependencyStatus.ERROR },
        });
    });

    it.each<[string, Record<string, string>, string]>([
        [
            'APP_VERSION wins over the commit SHA',
            { APP_VERSION: '1.4.0', VERCEL_GIT_COMMIT_SHA: SHA },
            '1.4.0',
        ],
        ['falls back to the commit SHA', { VERCEL_GIT_COMMIT_SHA: SHA }, SHA],
        ['falls back to unknown', {}, UNKNOWN_VERSION],
    ])('version: %s', async (_, env, expected) => {
        const report = await serviceWith(
            () => Promise.resolve([1]),
            env,
        ).check();
        expect(report.version).toBe(expected);
    });
});
