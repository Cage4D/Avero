import { HttpStatus } from '@nestjs/common';
import request, { type Response } from 'supertest';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import { NO_STORE } from '../../src/common/enums/cache.js';
import { BUILDS_ROUTE } from '../../src/common/enums/builds.js';
import type { ErrorEnvelope } from '../../src/common/errors/app.exception.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';

const BUILDS = `/${API_PREFIX}/${BUILDS_ROUTE}`;
const BOOT_TIMEOUT_MS = 30_000;
const VALID_BODY = { trim: 'gt-launch-edition', selected: ['wheel-21-carbon'] };

const errorOf = (res: Response) => (res.body as ErrorEnvelope).error;

/** Database-free: everything here is decided before the service reads a row. */
describe('Builds request handling (e2e)', () => {
    let ctx: TestAppContext;

    beforeAll(async () => {
        ctx = await bootTestApp({ inMemory: true });
    }, BOOT_TIMEOUT_MS);
    afterAll(() => ctx.close());

    it.each([
        ['totalPrice', { totalPrice: 1 }],
        ['a price object', { price: { total: 1 } }],
        ['basePrice', { basePrice: 0 }],
        ['a client-chosen code', { code: 'AV-7KQ2M9XD' }],
        ['rulesVersion', { rulesVersion: 99 }],
    ])(
        'Q-IV-05: E-10 rejects %s with 400 VALIDATION_FAILED',
        async (_, extra) => {
            const res = await request(ctx.httpServer)
                .post(BUILDS)
                .send({ ...VALID_BODY, ...extra });
            expect(res.status).toBe(HttpStatus.BAD_REQUEST);
            expect(errorOf(res).code).toBe(ErrorCode.VALIDATION_FAILED);
            expect(res.headers['cache-control']).toBe(NO_STORE);
        },
    );

    it('E-10 rejects the same malformed bodies as E-09', async () => {
        const res = await request(ctx.httpServer)
            .post(BUILDS)
            .send({ trim: 'GT_Launch', selected: ['Bad Code'] });
        expect(res.status).toBe(HttpStatus.BAD_REQUEST);
        expect(errorOf(res).code).toBe(ErrorCode.VALIDATION_FAILED);
    });

    it.each(['xyz', 'AV-0000OOOO', 'AV-7KQ2M9XDD', '%20'])(
        'Q-ER-07: the malformed code %j is 404 BUILD_NOT_FOUND, never 400',
        async (code) => {
            const res = await request(ctx.httpServer).get(`${BUILDS}/${code}`);
            expect(res.status).toBe(HttpStatus.NOT_FOUND);
            expect(errorOf(res)).toEqual({
                code: ErrorCode.BUILD_NOT_FOUND,
                message: 'Build not found',
            });
            expect(res.headers['cache-control']).toBe(NO_STORE);
            expect(res.headers.etag).toBeUndefined();
        },
    );
});
