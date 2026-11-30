import { HttpStatus } from '@nestjs/common';
import request from 'supertest';
import { LOAD_TEST_BYPASS_HEADER } from '../../src/common/enums/load-test.js';
import {
    RATE_LIMIT_POLICIES,
    RateLimitPolicy,
} from '../../src/common/enums/rate-limits.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';

const VALIDATE = `/${API_PREFIX}/configurator/validate`;
const { limit: LIMIT } =
    RATE_LIMIT_POLICIES[RateLimitPolicy.CONFIGURATOR_VALIDATE];
const SECRET = 'k6-staging-bypass-0123456789abcdef';
const BOOT_TIMEOUT_MS = 30_000;
const BURST_TIMEOUT_MS = 60_000;

/**
 * Q-PF-02 on the real pipeline (in-memory store): the k6 header lets one IP
 * past E-09's 120/min, and only with the exact secret. Bodies are invalid on
 * purpose: the guard runs before the validation pipe, so 400 means "let
 * through" and 429 means "limited", with no database.
 */
describe('Load-test bypass header (e2e, Q-PF-02)', () => {
    let ctx: TestAppContext;

    beforeAll(async () => {
        ctx = await bootTestApp({
            inMemory: true,
            env: {
                TRUSTED_IP_HEADER: 'x-real-ip',
                LOAD_TEST_BYPASS_SECRET: SECRET,
            },
        });
    }, BOOT_TIMEOUT_MS);
    afterAll(() => ctx.close());

    const post = (ip: string, bypass?: string) => {
        const req = request(ctx.httpServer).post(VALIDATE).set('x-real-ip', ip);
        if (bypass) req.set(LOAD_TEST_BYPASS_HEADER, bypass);
        return req.send({});
    };

    it(
        `lets ${LIMIT + 10} requests from one IP through with the secret`,
        async () => {
            for (let i = 0; i < LIMIT + 10; i++) {
                const res = await post('203.0.113.50', SECRET);
                expect(res.status).toBe(HttpStatus.BAD_REQUEST);
                expect(res.headers['x-ratelimit-remaining']).toBeUndefined();
            }
        },
        BURST_TIMEOUT_MS,
    );

    it(
        'a wrong secret is limited like any client: 429 after the limit',
        async () => {
            for (let i = 0; i < LIMIT; i++) {
                const res = await post('203.0.113.51', 'not-the-secret');
                expect(res.status).toBe(HttpStatus.BAD_REQUEST);
            }
            const blocked = await post('203.0.113.51', 'not-the-secret');
            expect(blocked.status).toBe(HttpStatus.TOO_MANY_REQUESTS);
        },
        BURST_TIMEOUT_MS,
    );
});
