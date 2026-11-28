import type { PrismaService } from '../database/prisma.service.js';
import {
    DependencyStatus,
    HEALTH_PING_TIMEOUT_MS,
    POSTGRES_PROBE,
} from '../enums/health.js';
import { ReadinessService } from './readiness.service.js';

const readinessWith = (ping: () => Promise<unknown>) =>
    new ReadinessService({
        $queryRaw: jest.fn(ping),
    } as unknown as PrismaService);

describe('ReadinessService', () => {
    afterEach(() => {
        jest.useRealTimers();
    });

    it('reports ok when the probe resolves', async () => {
        const readiness = readinessWith(() => Promise.resolve([1]));
        await expect(readiness.run(POSTGRES_PROBE)).resolves.toBe(
            DependencyStatus.OK,
        );
    });

    it('reports error when the probe rejects', async () => {
        const readiness = readinessWith(() =>
            Promise.reject(new Error('down')),
        );
        await expect(readiness.run(POSTGRES_PROBE)).resolves.toBe(
            DependencyStatus.ERROR,
        );
    });

    it('reports error when the probe outlasts the timeout', async () => {
        jest.useFakeTimers();
        const readiness = readinessWith(() => new Promise(() => undefined));
        const result = readiness.run(POSTGRES_PROBE);

        await jest.advanceTimersByTimeAsync(HEALTH_PING_TIMEOUT_MS);
        await expect(result).resolves.toBe(DependencyStatus.ERROR);
    });

    it('clears its timer once the probe settles', async () => {
        jest.useFakeTimers();
        const readiness = readinessWith(() => Promise.resolve([1]));

        await expect(readiness.run(POSTGRES_PROBE)).resolves.toBe(
            DependencyStatus.OK,
        );
        expect(jest.getTimerCount()).toBe(0);
    });

    it('reports error for an unregistered probe', async () => {
        const readiness = readinessWith(() => Promise.resolve([1]));
        await expect(readiness.run('nope')).resolves.toBe(
            DependencyStatus.ERROR,
        );
    });

    it('check() is ok only when every probe is ok', async () => {
        const readiness = readinessWith(() => Promise.resolve([1]));
        await expect(readiness.check()).resolves.toEqual({
            ok: true,
            checks: { [POSTGRES_PROBE]: DependencyStatus.OK },
        });

        readiness.register('redis', () => Promise.reject(new Error('down')));
        await expect(readiness.check()).resolves.toEqual({
            ok: false,
            checks: {
                [POSTGRES_PROBE]: DependencyStatus.OK,
                redis: DependencyStatus.ERROR,
            },
        });
    });
});
