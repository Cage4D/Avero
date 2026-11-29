import { HttpStatus, Logger } from '@nestjs/common';
import request, { type Response } from 'supertest';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import {
    RATE_LIMIT_POLICIES,
    RateLimitPolicy,
} from '../../src/common/enums/rate-limits.js';
import { MAX_SELECTED_OPTIONS } from '../../src/common/enums/catalogue.js';
import { NO_STORE } from '../../src/common/enums/cache.js';
import type { ErrorEnvelope } from '../../src/common/errors/app.exception.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import {
    RATE_LIMIT_PROBE_PATH,
    RateLimitProbeController,
} from './rate-limit-probe.controller.js';

const VALIDATE = `/${API_PREFIX}/configurator/validate`;
const PROBE = `/${API_PREFIX}/${RATE_LIMIT_PROBE_PATH}/closed`;
const { limit: LIMIT } =
    RATE_LIMIT_POLICIES[RateLimitPolicy.CONFIGURATOR_VALIDATE];
/** A request the validation pipe rejects: it still passes the guard first. */
const INVALID = {};
const BOOT_TIMEOUT_MS = 30_000;
/** 121 sequential requests; generous for a loaded machine. */
const BURST_TIMEOUT_MS = 60_000;

const codeOf = (res: Response) => (res.body as ErrorEnvelope).error.code;

describe('E-09 request validation (e2e)', () => {
    let ctx: TestAppContext;

    beforeAll(async () => {
        ctx = await bootTestApp({ inMemory: true });
    }, BOOT_TIMEOUT_MS);
    afterAll(() => ctx.close());

    const post = (body: unknown) =>
        request(ctx.httpServer)
            .post(VALIDATE)
            .send(body as object);

    it.each([
        ['a missing trim', { selected: [] }],
        ['a missing selection', { trim: 'gt-launch' }],
        [
            `more than ${MAX_SELECTED_OPTIONS} codes`,
            {
                trim: 'gt-launch',
                selected: Array.from(
                    { length: MAX_SELECTED_OPTIONS + 1 },
                    (_, i) => `opt-${i}`,
                ),
            },
        ],
        ['duplicate codes', { trim: 'gt-launch', selected: ['a', 'a'] }],
        ['a malformed code', { trim: 'gt-launch', selected: ['Bad Code'] }],
        ['a malformed trim', { trim: 'GT_Launch', selected: [] }],
        ['a non-string code', { trim: 'gt-launch', selected: [7] }],
        ['an unknown field', { trim: 'gt-launch', selected: [], extra: 1 }],
    ])('rejects %s with 400 VALIDATION_FAILED', async (_, body) => {
        const res = await post(body);
        expect(res.status).toBe(HttpStatus.BAD_REQUEST);
        expect(codeOf(res)).toBe(ErrorCode.VALIDATION_FAILED);
    });

    it('is never cached', async () => {
        const res = await post(INVALID);
        expect(res.headers['cache-control']).toBe(NO_STORE);
    });
});

describe('E-09 rate limit (e2e, Q-SE-04, Q-SE-05)', () => {
    let ctx: TestAppContext;

    beforeAll(async () => {
        ctx = await bootTestApp({
            inMemory: true,
            env: { TRUSTED_IP_HEADER: 'x-real-ip' },
        });
    }, BOOT_TIMEOUT_MS);
    afterAll(() => ctx.close());

    const post = (ip: string, spoofed?: string) => {
        const req = request(ctx.httpServer).post(VALIDATE).set('x-real-ip', ip);
        if (spoofed) req.set('x-forwarded-for', spoofed);
        return req.send(INVALID);
    };

    it(
        `allows ${LIMIT} a minute per IP, then 429 with rate-limit headers, despite spoofed X-Forwarded-For`,
        async () => {
            for (let i = 0; i < LIMIT; i++) {
                const res = await post('203.0.113.7', `198.51.100.${i % 250}`);
                expect(res.status).toBe(HttpStatus.BAD_REQUEST);
                expect(res.headers['x-ratelimit-remaining']).toBe(
                    String(LIMIT - i - 1),
                );
            }

            const blocked = await post('203.0.113.7', '198.51.100.251');
            expect(blocked.status).toBe(HttpStatus.TOO_MANY_REQUESTS);
            expect(codeOf(blocked)).toBe(ErrorCode.RATE_LIMITED);
            expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
            expect(blocked.headers['x-ratelimit-limit']).toBe(String(LIMIT));
            expect(blocked.headers['x-ratelimit-remaining']).toBe('0');
            expect(
                Number(blocked.headers['x-ratelimit-reset']),
            ).toBeGreaterThan(0);
        },
        BURST_TIMEOUT_MS,
    );

    it('counts a different trusted IP separately', async () => {
        const res = await post('203.0.113.8');
        expect(res.status).toBe(HttpStatus.BAD_REQUEST);
    });

    it('exposes the rate-limit headers to the browser', async () => {
        const res = await request(ctx.httpServer)
            .post(VALIDATE)
            .set('Origin', 'http://localhost:3000')
            .set('x-real-ip', '203.0.113.9')
            .send(INVALID);
        const exposed = String(res.headers['access-control-expose-headers'])
            .toLowerCase()
            .split(/,\s*/);
        expect(exposed).toEqual(
            expect.arrayContaining([
                'retry-after',
                'x-ratelimit-limit',
                'x-ratelimit-remaining',
                'x-ratelimit-reset',
            ]),
        );
    });
});

describe('Rate-limit store down (e2e, Q-RL-03)', () => {
    let ctx: TestAppContext;
    let warn: jest.SpyInstance;
    let error: jest.SpyInstance;

    beforeAll(async () => {
        warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
        error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
        ctx = await bootTestApp({
            inMemory: true,
            controllers: [RateLimitProbeController],
            env: { REDIS_URL: 'redis://127.0.0.1:1' },
        });
    }, BOOT_TIMEOUT_MS);
    afterAll(async () => {
        await ctx.close();
        warn.mockRestore();
        error.mockRestore();
    });

    it('fails open on E-09 and logs a warning', async () => {
        const res = await request(ctx.httpServer).post(VALIDATE).send(INVALID);
        expect(res.status).toBe(HttpStatus.BAD_REQUEST);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('fail open'));
    });

    it('fails closed on a fail-closed policy with 503 SERVICE_UNAVAILABLE', async () => {
        const res = await request(ctx.httpServer)
            .post(PROBE)
            .send({ email: 'admin@avero.example' });
        expect(res.status).toBe(HttpStatus.SERVICE_UNAVAILABLE);
        expect(codeOf(res)).toBe(ErrorCode.SERVICE_UNAVAILABLE);
        expect(error).toHaveBeenCalledWith(
            expect.stringContaining('fail closed'),
        );
    });
});
