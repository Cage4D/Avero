import type { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { RESEND_EMAILS_URL } from '../../../common/enums/enquiries.js';
import { AlertEmailClient } from './alert-email.client.js';

const values: Record<string, unknown> = {
    RESEND_API_KEY: 're_key',
    ALERT_EMAIL_FROM: 'AVERO <alerts@avero.example>',
    ALERT_EMAIL_TO: ['staff@avero.example'],
    ADMIN_ENQUIRY_URL: 'https://admin.avero.example/enquiries/',
};
const config = (overrides: Record<string, unknown> = {}) =>
    ({
        get: (key: string) => ({ ...values, ...overrides })[key],
    }) as unknown as ConfigService;

const REF = 'cm4x9k2l40000abcd1234efgh';

describe('AlertEmailClient (I-11, OD-03)', () => {
    let fetchSpy: jest.SpiedFunction<typeof fetch>;
    let warn: jest.SpyInstance;

    beforeEach(() => {
        fetchSpy = jest.spyOn(global, 'fetch');
        warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
        jest.spyOn(Logger.prototype, 'log').mockImplementation();
    });
    afterEach(() => jest.restoreAllMocks());

    it.each(Object.keys(values))('is off when %s is unset', async (key) => {
        const client = new AlertEmailClient(config({ [key]: undefined }));
        expect(client.enabled).toBe(false);
        await expect(
            client.send({ reference: REF, type: 'general' }),
        ).resolves.toBe(false);
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('Q-PV-05: sends type, reference and deep link only, idempotent per enquiry', async () => {
        fetchSpy.mockResolvedValue(
            new Response('{"id":"e1"}', { status: 200 }),
        );
        const client = new AlertEmailClient(config());
        await expect(
            client.send({ reference: REF, type: 'test_drive' }),
        ).resolves.toBe(true);

        const [url, init] = fetchSpy.mock.calls[0];
        expect(url).toBe(RESEND_EMAILS_URL);
        expect(init?.headers).toEqual({
            authorization: 'Bearer re_key',
            'content-type': 'application/json',
            'idempotency-key': `enquiry-${REF}`,
        });
        expect(init?.signal).toBeInstanceOf(AbortSignal);
        expect(
            JSON.parse(typeof init?.body === 'string' ? init.body : ''),
        ).toEqual({
            from: 'AVERO <alerts@avero.example>',
            to: ['staff@avero.example'],
            subject: 'New AVERO enquiry: test drive',
            text: `A new test drive enquiry arrived.\nReference: ${REF}\nOpen it: https://admin.avero.example/enquiries/${REF}`,
            tags: [{ name: 'type', value: 'test_drive' }],
        });
    });

    it.each([
        [
            'HTTP 422',
            () => Promise.resolve(new Response('{}', { status: 422 })),
        ],
        [
            'a timeout',
            () => Promise.reject(new DOMException('t', 'TimeoutError')),
        ],
        [
            'a network error',
            () => Promise.reject(new TypeError('fetch failed')),
        ],
    ])(
        '%s resolves false, logs reference and type only, never throws',
        async (_, impl) => {
            fetchSpy.mockImplementation(impl);
            const client = new AlertEmailClient(config());
            await expect(
                client.send({ reference: REF, type: 'vehicle' }),
            ).resolves.toBe(false);
            const line = String((warn.mock.calls[0] as unknown[])[0]);
            expect(line).toContain(REF);
            expect(line).toContain('vehicle');
            expect(line).not.toContain('re_key');
        },
    );
});
