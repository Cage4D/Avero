import { HttpStatus } from '@nestjs/common';
import request from 'supertest';
import { RATE_LIMIT_RESPONSE_HEADERS } from '../../src/common/enums/rate-limits.js';
import { REQUEST_ID_HEADER } from '../../src/common/enums/observability.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';

/** `CORS_ORIGINS` in the test environment (test/apitest.ts). */
const ALLOWED = 'http://localhost:3000';
const FOREIGN = 'https://evil.example';
const VALIDATE = `/${API_PREFIX}/configurator/validate`;
const HEALTH = `/${API_PREFIX}/health`;
const BOOT_TIMEOUT_MS = 30_000;

const listOf = (header: unknown) =>
    (typeof header === 'string' ? header : '')
        .toLowerCase()
        .split(',')
        .map((h) => h.trim());

describe('CORS (e2e, Q-SE-08)', () => {
    let ctx: TestAppContext;

    beforeAll(async () => {
        ctx = await bootTestApp({ inMemory: true });
    }, BOOT_TIMEOUT_MS);
    afterAll(() => ctx.close());

    it('answers a preflight from an allowed origin with credentials, methods and headers', async () => {
        const res = await request(ctx.httpServer)
            .options(VALIDATE)
            .set('Origin', ALLOWED)
            .set('Access-Control-Request-Method', 'POST')
            .set('Access-Control-Request-Headers', 'content-type');

        expect(res.status).toBe(HttpStatus.NO_CONTENT);
        expect(res.headers['access-control-allow-origin']).toBe(ALLOWED);
        expect(res.headers['access-control-allow-credentials']).toBe('true');
        expect(listOf(res.headers['access-control-allow-methods'])).toEqual(
            expect.arrayContaining(['get', 'post', 'patch', 'delete']),
        );
        expect(listOf(res.headers['access-control-allow-headers'])).toContain(
            'content-type',
        );
    });

    it('exposes the request id and rate-limit headers to an allowed origin', async () => {
        const res = await request(ctx.httpServer)
            .get(HEALTH)
            .set('Origin', ALLOWED);

        expect(res.headers['access-control-allow-origin']).toBe(ALLOWED);
        expect(res.headers['access-control-allow-credentials']).toBe('true');
        expect(listOf(res.headers['access-control-expose-headers'])).toEqual(
            expect.arrayContaining(
                [REQUEST_ID_HEADER, ...RATE_LIMIT_RESPONSE_HEADERS].map((h) =>
                    h.toLowerCase(),
                ),
            ),
        );
    });

    it.each([
        ['a preflight', 'options'],
        ['a simple request', 'get'],
    ] as const)(
        'gives a foreign origin no allow-origin on %s',
        async (_, method) => {
            const res = await request(ctx.httpServer)
                [method](method === 'get' ? HEALTH : VALIDATE)
                .set('Origin', FOREIGN)
                .set('Access-Control-Request-Method', 'POST');

            expect(res.headers['access-control-allow-origin']).toBeUndefined();
        },
    );
});
