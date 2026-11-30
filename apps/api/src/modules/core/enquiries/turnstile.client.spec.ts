import type { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { TURNSTILE_VERIFY_URL } from '../../../common/enums/enquiries.js';
import { TurnstileClient } from './turnstile.client.js';

const config = (secret?: string) =>
    ({ get: () => secret }) as unknown as ConfigService;

/** The form body the client posted. */
const formOf = (init?: RequestInit) =>
    new URLSearchParams(
        init?.body instanceof URLSearchParams ? init.body : undefined,
    );

const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status });

describe('TurnstileClient (I-10)', () => {
    let fetchSpy: jest.SpiedFunction<typeof fetch>;
    let warn: jest.SpyInstance;
    let error: jest.SpyInstance;

    beforeEach(() => {
        fetchSpy = jest.spyOn(global, 'fetch');
        warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
        error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    });
    afterEach(() => jest.restoreAllMocks());

    it('is off without a secret and never calls out', async () => {
        const client = new TurnstileClient(config(undefined));
        expect(client.enabled).toBe(false);
        await expect(client.verify('tok')).resolves.toBe('pass');
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('posts secret, token, remoteip and an idempotency key, with a timeout', async () => {
        fetchSpy.mockResolvedValue(reply({ success: true }));
        const client = new TurnstileClient(config('s3cret'));
        await expect(client.verify('tok', '203.0.113.7')).resolves.toBe('pass');

        const [url, init] = fetchSpy.mock.calls[0];
        expect(url).toBe(TURNSTILE_VERIFY_URL);
        expect(init?.method).toBe('POST');
        expect(init?.signal).toBeInstanceOf(AbortSignal);
        const body = formOf(init);
        expect(body.get('secret')).toBe('s3cret');
        expect(body.get('response')).toBe('tok');
        expect(body.get('remoteip')).toBe('203.0.113.7');
        expect(body.get('idempotency_key')).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('leaves remoteip out when the IP is unknown', async () => {
        fetchSpy.mockResolvedValue(reply({ success: true }));
        await new TurnstileClient(config('s')).verify('tok');
        const [, init] = fetchSpy.mock.calls[0];
        expect(formOf(init).has('remoteip')).toBe(false);
    });

    it.each([
        ['invalid-input-response'],
        ['timeout-or-duplicate'],
        ['missing-input-response'],
    ])('a bad token (%s) is fail', async (code) => {
        fetchSpy.mockResolvedValue(
            reply({ success: false, 'error-codes': [code] }),
        );
        await expect(
            new TurnstileClient(config('s')).verify('t'),
        ).resolves.toBe('fail');
    });

    it.each([
        [
            'internal-error',
            { success: false, 'error-codes': ['internal-error'] },
        ],
        ['no codes', { success: false, 'error-codes': [] }],
        ['an unknown code', { success: false, 'error-codes': ['new-code'] }],
        [
            'a mixed reply',
            {
                success: false,
                'error-codes': ['invalid-input-response', 'internal-error'],
            },
        ],
        ['a non-object reply', 'nope'],
    ])(
        'a provider-side answer (%s) is unavailable, logged as a warning',
        async (_, body) => {
            fetchSpy.mockResolvedValue(reply(body));
            await expect(
                new TurnstileClient(config('s')).verify('t'),
            ).resolves.toBe('unavailable');
            expect(warn).toHaveBeenCalled();
        },
    );

    it.each(['missing-input-secret', 'invalid-input-secret'])(
        'a secret error (%s) is unavailable, logged as an error',
        async (code) => {
            fetchSpy.mockResolvedValue(
                reply({ success: false, 'error-codes': [code] }),
            );
            await expect(
                new TurnstileClient(config('s')).verify('t'),
            ).resolves.toBe('unavailable');
            expect(error).toHaveBeenCalled();
        },
    );

    it.each([
        ['HTTP 500', () => Promise.resolve(reply({}, 500))],
        [
            'a timeout',
            () => Promise.reject(new DOMException('t', 'TimeoutError')),
        ],
        [
            'a network error',
            () => Promise.reject(new TypeError('fetch failed')),
        ],
        [
            'bad JSON',
            () => Promise.resolve(new Response('<html>', { status: 200 })),
        ],
    ])('%s is unavailable and never throws', async (_, impl) => {
        fetchSpy.mockImplementation(impl);
        await expect(
            new TurnstileClient(config('s')).verify('t'),
        ).resolves.toBe('unavailable');
        expect(warn).toHaveBeenCalled();
    });

    it('never logs the token or the secret', async () => {
        fetchSpy.mockResolvedValue(
            reply({ success: false, 'error-codes': ['invalid-input-secret'] }),
        );
        await new TurnstileClient(config('s3cret-value')).verify('tok-value');
        const lines = JSON.stringify([warn.mock.calls, error.mock.calls]);
        expect(lines).not.toContain('s3cret-value');
        expect(lines).not.toContain('tok-value');
    });
});
