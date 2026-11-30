import { HttpStatus } from '@nestjs/common';
import request, { type Response } from 'supertest';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import { NO_STORE } from '../../src/common/enums/cache.js';
import {
    ADMIN_ENQUIRIES_ROUTE,
    ENQUIRIES_ROUTE,
} from '../../src/common/enums/enquiries.js';
import type { ErrorEnvelope } from '../../src/common/errors/app.exception.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';

/** A well-formed address of exactly `total` characters (local part 64, labels ≤ 63). */
const emailOf = (total: number) => {
    const head = `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.`;
    return `${head}${'d'.repeat(total - head.length - 4)}.com`;
};

const ENQUIRIES = `/${API_PREFIX}/${ENQUIRIES_ROUTE}`;
const ADMIN = `/${API_PREFIX}/${ADMIN_ENQUIRIES_ROUTE}`;
const BOOT_TIMEOUT_MS = 30_000;

const VALID = {
    type: 'general',
    name: 'Ana Silva',
    email: 'ana@example.com',
    message: 'Hello',
    consent: true,
};

/** The UTC calendar date `days` from now (E-11 defines today in UTC). */
const utcDate = (days: number, years = 0) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + days);
    d.setUTCFullYear(d.getUTCFullYear() + years);
    return d.toISOString().slice(0, 10);
};

const errorOf = (res: Response) => (res.body as ErrorEnvelope).error;

/**
 * Database-free: every case is decided before the insert. The rate limit is
 * 5 per hour per IP, so each request presents its own client address.
 */
describe('Enquiries (e2e)', () => {
    let ctx: TestAppContext;
    let ip = 0;

    beforeAll(async () => {
        ctx = await bootTestApp({
            inMemory: true,
            env: {
                TRUSTED_IP_HEADER: 'x-real-ip',
                // Turnstile off: enquiries-turnstile.e2e-spec covers it on.
                TURNSTILE_SECRET_KEY: undefined,
            },
        });
    }, BOOT_TIMEOUT_MS);
    afterAll(() => ctx.close());

    const submit = (body: object) =>
        request(ctx.httpServer)
            .post(ENQUIRIES)
            .set('X-Real-IP', `192.0.2.${++ip}`)
            .send(body);

    it.each([
        ['a missing type', { type: undefined }],
        ['a missing name', { name: undefined }],
        ['a missing message', { message: undefined }],
        ['a missing consent', { consent: undefined }],
        ['a bad email', { email: 'nope' }],
        ['a bad phone', { phone: 'call me' }],
        ['an unknown field', { totalPrice: 1 }],
        ['a 121-character name', { name: 'a'.repeat(121) }],
        ['a 255-character email', { email: emailOf(255) }],
        ['a 33-character phone', { phone: '1'.repeat(33) }],
        ['a 4001-character message', { message: 'a'.repeat(4001) }],
        ['an unknown showroom', { type: 'test_drive', showroom: 'paris' }],
        ['an unknown type', { type: 'quote' }],
        ['showroom on a general enquiry', { showroom: 'lisbon_atelier' }],
        [
            'an impossible date',
            { type: 'test_drive', preferredDate: '2027-02-30' },
        ],
        ['a malformed build code', { buildCode: 'AV-0000OOOO' }],
        ['a 2049-character captchaToken', { captchaToken: 'a'.repeat(2049) }],
        ['preferredDate on a general enquiry', { preferredDate: utcDate(10) }],
        [
            'showroom on a vehicle enquiry',
            { type: 'vehicle', showroom: 'milan_studio' },
        ],
        [
            'a test drive for today',
            { type: 'test_drive', preferredDate: utcDate(0) },
        ],
        [
            'a test drive a year and a day ahead',
            { type: 'test_drive', preferredDate: utcDate(1, 1) },
        ],
    ])('Q-IV-06: rejects %s with 400 VALIDATION_FAILED', async (_, extra) => {
        const res = await submit({ ...VALID, ...extra });
        expect(res.status).toBe(HttpStatus.BAD_REQUEST);
        expect(errorOf(res).code).toBe(ErrorCode.VALIDATION_FAILED);
        expect(res.headers['cache-control']).toBe(NO_STORE);
    });

    it('consent false is 400 CONSENT_REQUIRED', async () => {
        const res = await submit({ ...VALID, consent: false });
        expect(res.status).toBe(HttpStatus.BAD_REQUEST);
        expect(errorOf(res).code).toBe(ErrorCode.CONSENT_REQUIRED);
    });

    it('I-10: with Turnstile off, a captchaToken is accepted and ignored', async () => {
        const fetchSpy = jest.spyOn(global, 'fetch');
        const res = await submit({
            ...VALID,
            consent: false,
            captchaToken: 'ignored',
        });
        expect(errorOf(res).code).toBe(ErrorCode.CONSENT_REQUIRED);
        expect(fetchSpy).not.toHaveBeenCalled();
        fetchSpy.mockRestore();
    });

    it('a filled honeypot is a silent 201 with a reference', async () => {
        const res = await submit({ ...VALID, website: 'http://spam.example' });
        expect(res.status).toBe(HttpStatus.CREATED);
        expect((res.body as { data: unknown }).data).toEqual({
            reference: expect.stringMatching(/^c[0-9a-z]{24}$/) as unknown,
            received: true,
            demo: true,
        });
    });

    it.each([
        ['GET', ADMIN],
        ['GET', `${ADMIN}/cm4x9k2l40000abcd1234efgh`],
    ])('%s %s without a session is 401', async (_, path) => {
        const res = await request(ctx.httpServer).get(path);
        expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
    });
});
