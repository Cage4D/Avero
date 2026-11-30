import type { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import type { EnquiryRepo } from '../../../common/repos/enquiry.repo.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { LogHasher } from '../../../common/observability/log-hasher.js';
import { EnquiryIntakeService } from './enquiry-intake.service.js';
import type { TurnstileClient, TurnstileOutcome } from './turnstile.client.js';
import type { AlertEmailClient } from './alert-email.client.js';
import type { CreateEnquiryDto } from './dto/index.js';

const IP = '203.0.113.77';
const hasher = new LogHasher({
    getOrThrow: () => 'log-secret',
} as unknown as ConfigService);

const general: CreateEnquiryDto = {
    type: 'general',
    name: 'Ana Silva',
    email: 'ana.silva@example.com',
    phone: '+351 912 345 678',
    message: 'Secret message 42',
    consent: true,
};

const setup = (enabled: boolean, outcome: TurnstileOutcome = 'pass') => {
    const repo = { create: jest.fn().mockResolvedValue({ id: 'x' }) };
    const turnstile = { enabled, verify: jest.fn().mockResolvedValue(outcome) };
    const alerts = { send: jest.fn().mockResolvedValue(true) };
    const service = new EnquiryIntakeService(
        repo as unknown as EnquiryRepo,
        hasher,
        turnstile as unknown as TurnstileClient,
        alerts as unknown as AlertEmailClient,
    );
    return { service, repo, turnstile, alerts };
};

const failure = (promise: Promise<unknown>) =>
    promise.then(
        () => undefined,
        (e: unknown) => e,
    );

describe('EnquiryIntakeService: Turnstile (I-10) and staff alert (I-11)', () => {
    beforeEach(() => {
        jest.spyOn(Logger.prototype, 'log').mockImplementation();
        jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    });
    afterEach(() => jest.restoreAllMocks());

    it('Turnstile off: a token is ignored and never sent anywhere', async () => {
        const { service, repo, turnstile } = setup(false);
        await service.submit({ ...general, captchaToken: 'tok' }, { ip: IP });
        expect(turnstile.verify).not.toHaveBeenCalled();
        expect(repo.create).toHaveBeenCalled();
    });

    it.each([undefined, ''])(
        'Turnstile on: token %p is CAPTCHA_FAILED and stores nothing',
        async (captchaToken) => {
            const { service, repo, turnstile } = setup(true);
            await expect(
                failure(service.submit({ ...general, captchaToken }, {})),
            ).resolves.toMatchObject({ code: ErrorCode.CAPTCHA_FAILED });
            expect(turnstile.verify).not.toHaveBeenCalled();
            expect(repo.create).not.toHaveBeenCalled();
        },
    );

    it('Turnstile on: a token the provider rejects is CAPTCHA_FAILED', async () => {
        const { service, repo } = setup(true, 'fail');
        await expect(
            failure(service.submit({ ...general, captchaToken: 'bad' }, {})),
        ).resolves.toMatchObject({ code: ErrorCode.CAPTCHA_FAILED });
        expect(repo.create).not.toHaveBeenCalled();
    });

    it.each<TurnstileOutcome>(['pass', 'unavailable'])(
        'Turnstile on: outcome %s stores the enquiry, verifying with the client IP',
        async (outcome) => {
            const { service, repo, turnstile } = setup(true, outcome);
            await service.submit(
                { ...general, captchaToken: 'tok' },
                { ip: IP },
            );
            expect(turnstile.verify).toHaveBeenCalledWith('tok', IP);
            expect(repo.create).toHaveBeenCalled();
        },
    );

    it('order: the honeypot answers before Turnstile is asked', async () => {
        const { service, turnstile, repo } = setup(true);
        const receipt = await service.submit(
            { ...general, website: 'spam' },
            {},
        );
        expect(receipt.received).toBe(true);
        expect(turnstile.verify).not.toHaveBeenCalled();
        expect(repo.create).not.toHaveBeenCalled();
    });

    it('order: Turnstile is checked before consent', async () => {
        const { service } = setup(true);
        await expect(
            failure(service.submit({ ...general, consent: false }, {})),
        ).resolves.toMatchObject({ code: ErrorCode.CAPTCHA_FAILED });
    });

    it('Q-PV-05: the alert gets only the reference and type, after the insert', async () => {
        const { service, repo, alerts } = setup(false);
        const receipt = await service.submit(general, { ip: IP });
        expect(alerts.send).toHaveBeenCalledTimes(1);
        expect(alerts.send).toHaveBeenCalledWith({
            reference: receipt.reference,
            type: 'general',
        });
        expect(repo.create.mock.invocationCallOrder[0]).toBeLessThan(
            alerts.send.mock.invocationCallOrder[0],
        );
    });

    it('no alert when nothing is stored (honeypot, CAPTCHA_FAILED, insert error)', async () => {
        const honeypot = setup(false);
        await honeypot.service.submit({ ...general, website: 'x' }, {});
        expect(honeypot.alerts.send).not.toHaveBeenCalled();

        const captcha = setup(true, 'fail');
        await failure(
            captcha.service.submit({ ...general, captchaToken: 't' }, {}),
        );
        expect(captcha.alerts.send).not.toHaveBeenCalled();

        const broken = setup(false);
        broken.repo.create.mockRejectedValue(new Error('db down'));
        await failure(broken.service.submit(general, {}));
        expect(broken.alerts.send).not.toHaveBeenCalled();
    });

    it('I-11: the response does not wait for the alert', async () => {
        const { service, alerts } = setup(false);
        alerts.send.mockReturnValue(new Promise<boolean>(() => undefined));
        await expect(service.submit(general, {})).resolves.toMatchObject({
            received: true,
        });
    });
});
