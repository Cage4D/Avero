import { HttpStatus } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../src/common/database/prisma.service.js';
import { NO_STORE } from '../../src/common/enums/cache.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import {
    DependencyStatus,
    HealthStatus,
} from '../../src/common/enums/health.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';

const VERSION = '1.4.0-e2e';
const HEALTH = `/${API_PREFIX}/health`;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

describe('GET /health (e2e, Q-OB-05)', () => {
    let ctx: TestAppContext;

    beforeAll(async () => {
        ctx = await bootTestApp({
            inMemory: true,
            env: { APP_VERSION: VERSION },
        });
    });

    afterAll(async () => {
        await ctx?.close();
    });

    it('answers 200 ok with database status, version and time', async () => {
        const res = await request(ctx.httpServer)
            .get(HEALTH)
            .expect(HttpStatus.OK);

        expect(res.body).toMatchObject({
            statusCode: HttpStatus.OK,
            data: {
                status: HealthStatus.OK,
                checks: { database: DependencyStatus.OK },
                version: VERSION,
            },
        });
        expect((res.body as { data: { time: string } }).data.time).toMatch(
            ISO_TIME,
        );
        expect(res.headers['cache-control']).toBe(NO_STORE);
    });

    it('answers 503 SERVICE_UNAVAILABLE when the database is down', async () => {
        const prisma = ctx.app.get(PrismaService);
        jest.spyOn(prisma, '$queryRaw').mockRejectedValueOnce(
            new Error('connect ECONNREFUSED'),
        );

        const res = await request(ctx.httpServer)
            .get(HEALTH)
            .expect(HttpStatus.SERVICE_UNAVAILABLE);

        expect(res.body).toEqual({
            error: {
                code: ErrorCode.SERVICE_UNAVAILABLE,
                message: expect.any(String) as string,
                details: {
                    status: HealthStatus.DEGRADED,
                    checks: { database: DependencyStatus.ERROR },
                    version: VERSION,
                    time: expect.stringMatching(ISO_TIME) as string,
                },
            },
        });
        expect(res.headers['cache-control']).toBe(NO_STORE);
        expect(res.headers['x-request-id']).toBeDefined();
    });
});
