import { HttpStatus } from '@nestjs/common';
import { SwaggerModule } from '@nestjs/swagger';
import request from 'supertest';
import { NO_STORE } from '../../src/common/enums/cache.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import {
    CRON_PUBLISH_PATH,
    CRON_RETENTION_PATH,
    CRON_ROUTE,
} from '../../src/common/enums/jobs.js';
import type { ErrorEnvelope } from '../../src/common/errors/app.exception.js';
import {
    API_PREFIX,
    documentOptions,
    swaggerConfig,
} from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';

const SECRET = 'cron-secret-0123456789';
const PATHS = [CRON_RETENTION_PATH, CRON_PUBLISH_PATH].map(
    (p) => `/${API_PREFIX}/${CRON_ROUTE}/${p}`,
);
const BOOT_TIMEOUT_MS = 30_000;

describe('Cron routes (e2e)', () => {
    let ctx: TestAppContext;

    beforeAll(async () => {
        ctx = await bootTestApp({
            inMemory: true,
            env: { CRON_SECRET: SECRET },
        });
    }, BOOT_TIMEOUT_MS);
    afterAll(() => ctx.close());

    describe.each(PATHS)('%s', (path) => {
        it.each([
            ['no Authorization header', undefined],
            ['a wrong secret', `Bearer ${SECRET}x`],
            ['the secret without the Bearer scheme', SECRET],
        ])(
            'refuses %s with 401 UNAUTHORIZED, no-store (Q-AZ-07)',
            async (_, auth) => {
                const req = request(ctx.httpServer).get(path);
                if (auth) req.set('Authorization', auth);
                const res = await req.expect(HttpStatus.UNAUTHORIZED);
                expect((res.body as ErrorEnvelope).error.code).toBe(
                    ErrorCode.UNAUTHORIZED,
                );
                expect(res.headers['cache-control']).toBe(NO_STORE);
            },
        );
    });

    it('keeps the cron routes out of the OpenAPI document', () => {
        const document = SwaggerModule.createDocument(
            ctx.app,
            swaggerConfig,
            documentOptions,
        );
        const internal = Object.keys(document.paths).filter((p) =>
            p.includes(CRON_ROUTE),
        );
        expect(internal).toEqual([]);
    });
});

describe('Cron routes without CRON_SECRET (local)', () => {
    let ctx: TestAppContext;

    beforeAll(async () => {
        ctx = await bootTestApp({
            inMemory: true,
            env: { CRON_SECRET: undefined },
        });
    }, BOOT_TIMEOUT_MS);
    afterAll(() => ctx.close());

    it('refuses every call, even an empty bearer', async () => {
        for (const path of PATHS) {
            await request(ctx.httpServer)
                .get(path)
                .set('Authorization', 'Bearer ')
                .expect(HttpStatus.UNAUTHORIZED);
        }
    });
});
