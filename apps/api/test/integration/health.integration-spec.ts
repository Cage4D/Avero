import { execFileSync } from 'node:child_process';
import { HttpStatus } from '@nestjs/common';
import request from 'supertest';
import {
    PostgreSqlContainer,
    type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import {
    DependencyStatus,
    HEALTH_PING_TIMEOUT_MS,
    HealthStatus,
} from '../../src/common/enums/health.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';

const HEALTH = `/${API_PREFIX}/health`;
/** Upper bound for a degraded answer: the ping timeout plus request overhead. */
const DEGRADED_WITHIN_MS = HEALTH_PING_TIMEOUT_MS + 1_500;

const docker = (...args: string[]) =>
    execFileSync('docker', args, { stdio: 'ignore' });

/** S-22 against real Postgres: a frozen database times out, a stopped one fails. */
describe('GET /health against real Postgres (integration)', () => {
    let pgContainer: StartedPostgreSqlContainer;
    let ctx: TestAppContext;
    let paused = false;
    let stopped = false;

    beforeAll(async () => {
        pgContainer = await new PostgreSqlContainer(
            'postgres:17-alpine',
        ).start();
        ctx = await bootTestApp({
            inMemory: false,
            env: { DATABASE_URL: pgContainer.getConnectionUri() },
        });
    });

    afterAll(async () => {
        if (paused) docker('unpause', pgContainer.getId());
        await ctx?.close();
        if (!stopped) await pgContainer?.stop();
    });

    const timedGet = async () => {
        const started = Date.now();
        const res = await request(ctx.httpServer).get(HEALTH);
        return { res, elapsed: Date.now() - started };
    };

    const expectDegraded = (body: unknown) =>
        expect(body).toMatchObject({
            error: {
                code: ErrorCode.SERVICE_UNAVAILABLE,
                details: {
                    status: HealthStatus.DEGRADED,
                    checks: { database: DependencyStatus.ERROR },
                },
            },
        });

    it('answers 200 ok while Postgres is up', async () => {
        const { res } = await timedGet();
        expect(res.status).toBe(HttpStatus.OK);
        expect(res.body).toMatchObject({
            data: {
                status: HealthStatus.OK,
                checks: { database: DependencyStatus.OK },
            },
        });
    });

    it('answers 503 after the 1 s timeout when Postgres hangs, then recovers', async () => {
        docker('pause', pgContainer.getId());
        paused = true;

        const { res, elapsed } = await timedGet();
        expect(res.status).toBe(HttpStatus.SERVICE_UNAVAILABLE);
        expectDegraded(res.body);
        expect(elapsed).toBeGreaterThanOrEqual(HEALTH_PING_TIMEOUT_MS - 50);
        expect(elapsed).toBeLessThan(DEGRADED_WITHIN_MS);

        docker('unpause', pgContainer.getId());
        paused = false;

        const recovered = await timedGet();
        expect(recovered.res.status).toBe(HttpStatus.OK);
    });

    it('answers 503 promptly once Postgres is stopped', async () => {
        await pgContainer.stop();
        stopped = true;

        const { res, elapsed } = await timedGet();
        expect(res.status).toBe(HttpStatus.SERVICE_UNAVAILABLE);
        expectDegraded(res.body);
        expect(elapsed).toBeLessThan(DEGRADED_WITHIN_MS);
    });
});
