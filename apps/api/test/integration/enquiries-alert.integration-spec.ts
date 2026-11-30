import { HttpStatus } from '@nestjs/common';
import request, { type Response } from 'supertest';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { PrismaService } from '../../src/common/database/prisma.service.js';
import {
    ENQUIRIES_ROUTE,
    RESEND_EMAILS_URL,
    TURNSTILE_VERIFY_URL,
} from '../../src/common/enums/enquiries.js';
import type { EnquiryReceiptDto } from '../../src/modules/core/enquiries/dto/index.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import { startSeededPostgres } from './seeded-postgres.js';

const ENQUIRIES = `/${API_PREFIX}/${ENQUIRIES_ROUTE}`;
const ADMIN_URL = 'https://admin.avero.example/enquiries';

const BODY = {
    type: 'test_drive',
    name: 'Ana Silva',
    email: 'ana@example.com',
    phone: '+351 912 345 678',
    message: 'Private message for the integration test',
    consent: true,
    captchaToken: 'turnstile-token',
};

const referenceOf = (res: Response) =>
    (res.body as { data: EnquiryReceiptDto }).data.reference;

let nextIp = 0;

/**
 * I-10 + I-11 on a real Postgres: Turnstile and Resend are stubbed at fetch,
 * so nothing leaves the machine. The alert is fire-and-forget, so the test
 * waits for its call rather than for the response.
 */
describe('Enquiries: Turnstile + staff alert against Postgres (integration)', () => {
    let pgContainer: StartedPostgreSqlContainer;
    let ctx: TestAppContext;
    let prisma: PrismaService;
    let fetchSpy: jest.SpiedFunction<typeof fetch>;
    let resendStatus = 200;
    let turnstileDown = false;

    const resendCalls = () =>
        fetchSpy.mock.calls.filter(([url]) => url === RESEND_EMAILS_URL);
    const waitForResend = async (count: number) => {
        for (let i = 0; i < 100 && resendCalls().length < count; i++) {
            await new Promise((r) => setTimeout(r, 20));
        }
        return resendCalls();
    };
    const submit = () =>
        request(ctx.httpServer)
            .post(ENQUIRIES)
            .set('X-Real-IP', `203.0.113.${++nextIp}`)
            .send(BODY)
            .expect(HttpStatus.CREATED);

    beforeAll(async () => {
        let databaseUrl: string;
        ({ container: pgContainer, databaseUrl } = await startSeededPostgres());
        ctx = await bootTestApp({
            inMemory: false,
            env: {
                DATABASE_URL: databaseUrl,
                TRUSTED_IP_HEADER: 'x-real-ip',
                TURNSTILE_SECRET_KEY: 'turnstile-test-secret',
                RESEND_API_KEY: 're_test_key',
                ALERT_EMAIL_FROM: 'AVERO <alerts@avero.example>',
                ALERT_EMAIL_TO: 'staff@avero.example',
                ADMIN_ENQUIRY_URL: ADMIN_URL,
            },
        });
        prisma = ctx.app.get(PrismaService);
        const realFetch = global.fetch;
        fetchSpy = jest
            .spyOn(global, 'fetch')
            .mockImplementation((input, init) => {
                if (input === TURNSTILE_VERIFY_URL) {
                    if (turnstileDown) {
                        return Promise.reject(new TypeError('fetch failed'));
                    }
                    return Promise.resolve(
                        new Response('{"success":true}', { status: 200 }),
                    );
                }
                if (input === RESEND_EMAILS_URL) {
                    return Promise.resolve(
                        new Response('{"id":"email-1"}', {
                            status: resendStatus,
                        }),
                    );
                }
                return realFetch(input, init);
            });
    });

    afterAll(async () => {
        fetchSpy?.mockRestore();
        await ctx?.close();
        await pgContainer?.stop();
    });

    it('I-11, Q-PV-05: stores the enquiry and alerts staff with type, reference and link only', async () => {
        const reference = referenceOf(await submit());

        const row = await prisma.enquiry.findUnique({
            where: { id: reference },
        });
        expect(row).toMatchObject({ type: 'test_drive', status: 'new' });

        const [[, init]] = await waitForResend(1);
        const sent = typeof init?.body === 'string' ? init.body : '';
        expect(JSON.parse(sent)).toMatchObject({
            to: ['staff@avero.example'],
            subject: 'New AVERO enquiry: test drive',
        });
        expect(sent).toContain(`${ADMIN_URL}/${reference}`);
        for (const secret of [
            BODY.name,
            BODY.email,
            '912 345 678',
            BODY.message,
            BODY.captchaToken,
        ]) {
            expect(sent).not.toContain(secret);
        }
    });

    it('Q-RL-04: with Turnstile unreachable and Resend failing, still 201 and stored', async () => {
        turnstileDown = true;
        resendStatus = 500;
        const before = resendCalls().length;
        const reference = referenceOf(await submit());
        await waitForResend(before + 1);
        expect(await prisma.enquiry.count({ where: { id: reference } })).toBe(
            1,
        );
    });
});
