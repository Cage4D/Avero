import { randomUUID } from 'node:crypto';
import { HttpStatus, Logger } from '@nestjs/common';
import request, { type Response } from 'supertest';
import { NO_STORE } from '../../src/common/enums/cache.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import type { ErrorEnvelope } from '../../src/common/errors/app.exception.js';
import { VALIDATION_FAILED_MESSAGE } from '../../src/common/errors/validation.js';
import { INTERNAL_ERROR_MESSAGE } from '../../src/common/filters/http-exception.filter.js';
import { API_PREFIX } from '../../src/openapi.js';
import { ADMIN_AUTH_ROUTE } from '../../src/common/enums/auth.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import {
    DEGRADED_DETAILS,
    ERROR_PROBE_PATH,
    ErrorProbeController,
    LEAKY_MESSAGE,
    TAKEN_MESSAGE,
} from './error-probe.controller.js';

const PROBE = `/${API_PREFIX}/${ERROR_PROBE_PATH}`;
const ADMIN_AUTH = `/${API_PREFIX}/${ADMIN_AUTH_ROUTE}`;
/** The default CORS_ORIGINS of bootTestApp; admin writes need it (OriginGuard). */
const ALLOWED_ORIGIN = 'http://localhost:3000';

/**
 * Q-ER-01: every error is `{ error: { code, message, details? } }` with a request ID
 * and no-store. 429 with Retry-After is covered in observability.e2e-spec.
 */
const expectError = (
    res: Response,
    code: ErrorCode,
): ErrorEnvelope['error'] => {
    const body = res.body as ErrorEnvelope;
    expect(Object.keys(body)).toEqual(['error']);
    expect(body.error.code).toBe(code);
    expect(typeof body.error.message).toBe('string');
    expect(res.headers['x-request-id']).toBeDefined();
    expect(res.headers['cache-control']).toBe(NO_STORE);
    return body.error;
};

describe('Error envelope (e2e)', () => {
    let ctx: TestAppContext;
    let errorSpy: jest.SpyInstance;

    beforeAll(async () => {
        ctx = await bootTestApp({
            inMemory: true,
            controllers: [ErrorProbeController],
        });
    });

    beforeEach(() => {
        errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    });

    afterEach(() => {
        errorSpy.mockRestore();
    });

    afterAll(async () => {
        await ctx?.close();
    });

    it('400: lists failed fields, unknown fields included', async () => {
        const res = await request(ctx.httpServer)
            .post(`${ADMIN_AUTH}/login`)
            .set('Origin', ALLOWED_ORIGIN)
            .send({ email: 'not-an-email', password: 'secret', colour: 'red' })
            .expect(HttpStatus.BAD_REQUEST);

        const error = expectError(res, ErrorCode.VALIDATION_FAILED);
        expect(error.message).toBe(VALIDATION_FAILED_MESSAGE);
        expect(error.details?.fields).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ path: 'email', rule: 'isEmail' }),
                expect.objectContaining({
                    path: 'colour',
                    rule: 'whitelistValidation',
                }),
            ]),
        );
    });

    it('400: a malformed UUID gets the same field shape', async () => {
        const res = await request(ctx.httpServer)
            .get(`${PROBE}/items/not-a-uuid`)
            .expect(HttpStatus.BAD_REQUEST);

        expect(expectError(res, ErrorCode.VALIDATION_FAILED).details).toEqual({
            fields: [
                { path: 'id', rule: 'isUuid', message: 'id must be a UUID' },
            ],
        });

        await request(ctx.httpServer)
            .get(`${PROBE}/items/${randomUUID()}`)
            .expect(HttpStatus.OK);
    });

    it('401: no session', async () => {
        const res = await request(ctx.httpServer)
            .get(`${PROBE}/guarded`)
            .expect(HttpStatus.UNAUTHORIZED);

        expectError(res, ErrorCode.UNAUTHORIZED);
    });

    it('401: /admin/auth/me without the access cookie', async () => {
        const res = await request(ctx.httpServer)
            .get(`${ADMIN_AUTH}/me`)
            .expect(HttpStatus.UNAUTHORIZED);

        expectError(res, ErrorCode.UNAUTHORIZED);
    });

    it('401: an unknown login is INVALID_CREDENTIALS', async () => {
        const res = await request(ctx.httpServer)
            .post(`${ADMIN_AUTH}/login`)
            .set('Origin', ALLOWED_ORIGIN)
            .send({ email: 'nobody@example.com', password: 'wrong-password' })
            .expect(HttpStatus.UNAUTHORIZED);

        expectError(res, ErrorCode.INVALID_CREDENTIALS);
    });

    it('403: a plain ForbiddenException maps to FORBIDDEN', async () => {
        const res = await request(ctx.httpServer)
            .get(`${PROBE}/forbidden`)
            .expect(HttpStatus.FORBIDDEN);

        expectError(res, ErrorCode.FORBIDDEN);
    });

    it('403: an admin write from a foreign Origin is FORBIDDEN (Q-AZ-08)', async () => {
        const res = await request(ctx.httpServer)
            .post(`${ADMIN_AUTH}/logout`)
            .set('Origin', 'https://evil.example')
            .expect(HttpStatus.FORBIDDEN);

        expectError(res, ErrorCode.FORBIDDEN);
    });

    it('404: an unknown route is RESOURCE_NOT_FOUND', async () => {
        const res = await request(ctx.httpServer)
            .get(`/${API_PREFIX}/no-such-route`)
            .expect(HttpStatus.NOT_FOUND);

        expectError(res, ErrorCode.RESOURCE_NOT_FOUND);
    });

    it('409: a *_TAKEN AppException keeps its code and message', async () => {
        const res = await request(ctx.httpServer)
            .get(`${PROBE}/taken`)
            .expect(HttpStatus.CONFLICT);

        expect(expectError(res, ErrorCode.SLUG_TAKEN).message).toBe(
            TAKEN_MESSAGE,
        );
    });

    it('500: an unexpected failure is INTERNAL_ERROR with no internals', async () => {
        const res = await request(ctx.httpServer)
            .get(`${PROBE}/boom`)
            .expect(HttpStatus.INTERNAL_SERVER_ERROR);

        expect(expectError(res, ErrorCode.INTERNAL_ERROR)).toEqual({
            code: ErrorCode.INTERNAL_ERROR,
            message: INTERNAL_ERROR_MESSAGE,
        });
        expect(JSON.stringify(res.body)).not.toContain('10.0.0.5');
        expect(errorSpy).toHaveBeenCalledWith(
            `500 ${LEAKY_MESSAGE}`,
            expect.any(String),
        );
    });

    it('503: an AppException passes its details through unchanged', async () => {
        const res = await request(ctx.httpServer)
            .get(`${PROBE}/degraded`)
            .expect(HttpStatus.SERVICE_UNAVAILABLE);

        expect(expectError(res, ErrorCode.SERVICE_UNAVAILABLE).details).toEqual(
            DEGRADED_DETAILS,
        );
    });
});
