import { HttpStatus } from '@nestjs/common';
import request, { type Response } from 'supertest';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import {
    ENQUIRIES_ROUTE,
    TURNSTILE_VERIFY_URL,
} from '../../src/common/enums/enquiries.js';
import type { ErrorEnvelope } from '../../src/common/errors/app.exception.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';

const ENQUIRIES = `/${API_PREFIX}/${ENQUIRIES_ROUTE}`;
const BOOT_TIMEOUT_MS = 30_000;

const VALID = {
    type: 'general',
    name: 'Ana Silva',
    email: 'ana@example.com',
    message: 'Hello',
    consent: true,
};

const errorOf = (res: Response) => (res.body as ErrorEnvelope).error;

const siteverify = (body: unknown) =>
    Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));

/**
 * I-10 with Turnstile on. Database-free: consent false stops an accepted
 * request before the insert, so it shows the check let the request through.
 * siteverify is stubbed; nothing leaves the machine.
 */
describe('Enquiries: Turnstile on (e2e, I-10)', () => {
    let ctx: TestAppContext;
    let ip = 0;
    let fetchSpy: jest.SpiedFunction<typeof fetch>;

    beforeAll(async () => {
        ctx = await bootTestApp({
            inMemory: true,
            env: {
                TRUSTED_IP_HEADER: 'x-real-ip',
                TURNSTILE_SECRET_KEY: 'turnstile-test-secret',
            },
        });
    }, BOOT_TIMEOUT_MS);
    afterAll(() => ctx.close());
    beforeEach(() => {
        fetchSpy = jest.spyOn(global, 'fetch');
    });
    afterEach(() => fetchSpy.mockRestore());

    const submit = (body: object, clientIp = `192.0.2.${++ip}`) =>
        request(ctx.httpServer)
            .post(ENQUIRIES)
            .set('X-Real-IP', clientIp)
            .send(body);

    it('Q-RL-04: no token is 400 CAPTCHA_FAILED, without calling Cloudflare', async () => {
        const res = await submit(VALID);
        expect(res.status).toBe(HttpStatus.BAD_REQUEST);
        expect(errorOf(res).code).toBe(ErrorCode.CAPTCHA_FAILED);
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('Q-RL-04: a token Cloudflare rejects is 400 CAPTCHA_FAILED', async () => {
        fetchSpy.mockImplementation(() =>
            siteverify({
                success: false,
                'error-codes': ['invalid-input-response'],
            }),
        );
        const res = await submit({ ...VALID, captchaToken: 'bad-token' });
        expect(res.status).toBe(HttpStatus.BAD_REQUEST);
        expect(errorOf(res).code).toBe(ErrorCode.CAPTCHA_FAILED);
    });

    it('a passing token goes on to the next check, sending the trusted client IP', async () => {
        fetchSpy.mockImplementation(() => siteverify({ success: true }));
        const res = await submit(
            { ...VALID, consent: false, captchaToken: 'good-token' },
            '198.51.100.23',
        );
        expect(errorOf(res).code).toBe(ErrorCode.CONSENT_REQUIRED);

        const [url, init] = fetchSpy.mock.calls[0];
        expect(url).toBe(TURNSTILE_VERIFY_URL);
        const body = new URLSearchParams(
            init?.body instanceof URLSearchParams ? init.body : undefined,
        );
        expect(body.get('response')).toBe('good-token');
        expect(body.get('remoteip')).toBe('198.51.100.23');
    });

    it('Cloudflare unreachable: the request is accepted (provider down → accept)', async () => {
        fetchSpy.mockImplementation(() =>
            Promise.reject(new TypeError('fetch failed')),
        );
        const res = await submit({
            ...VALID,
            consent: false,
            captchaToken: 'any-token',
        });
        expect(errorOf(res).code).toBe(ErrorCode.CONSENT_REQUIRED);
    });

    it('the honeypot still answers first with a silent 201', async () => {
        const res = await submit({ ...VALID, website: 'spam' });
        expect(res.status).toBe(HttpStatus.CREATED);
        expect(fetchSpy).not.toHaveBeenCalled();
    });
});
