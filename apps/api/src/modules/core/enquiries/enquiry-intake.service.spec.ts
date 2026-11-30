import type { ConfigService } from '@nestjs/config';
import { HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client.js';
import type { EnquiryRepo } from '../../../common/repos/enquiry.repo.js';
import { RepoError } from '../../../common/errors/repo.error.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { RECORD_NOT_FOUND } from '../../../common/enums/prisma.js';
import { LogHasher } from '../../../common/observability/log-hasher.js';
import { EnquiryIntakeService } from './enquiry-intake.service.js';
import type { TurnstileClient } from './turnstile.client.js';
import type { AlertEmailClient } from './alert-email.client.js';
import type { CreateEnquiryDto } from './dto/index.js';

const NOW = new Date('2026-11-29T15:00:00.000Z');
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

const testDrive = (preferredDate: string): CreateEnquiryDto => ({
    ...general,
    type: 'test_drive',
    preferredDate,
    showroom: 'lisbon_atelier',
});

const setup = () => {
    const repo = { create: jest.fn().mockResolvedValue({ id: 'x' }) };
    const service = new EnquiryIntakeService(
        repo as unknown as EnquiryRepo,
        hasher,
        // Turnstile and the alert are off here; enquiry-intake.captcha.spec covers them.
        { enabled: false, verify: jest.fn() } as unknown as TurnstileClient,
        {
            send: jest.fn().mockResolvedValue(false),
        } as unknown as AlertEmailClient,
    );
    const logs = [
        jest.spyOn(Logger.prototype, 'log').mockImplementation(),
        jest.spyOn(Logger.prototype, 'warn').mockImplementation(),
    ];
    const logged = () =>
        logs.flatMap((spy) => spy.mock.calls.map((c) => String(c[0])));
    return { service, repo, logged };
};

const failure = (promise: Promise<unknown>) =>
    promise.then(
        () => undefined,
        (e: unknown) => e,
    );

const REFERENCE = /^c[0-9a-z]{24}$/;

describe('EnquiryIntakeService (S-08, S-20)', () => {
    beforeEach(() => jest.useFakeTimers({ now: NOW }));
    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    it('stores the enquiry with its reference as id, status new and consentAt', async () => {
        const { service, repo } = setup();
        const receipt = await service.submit(general, { ip: IP });

        expect(receipt).toEqual({
            reference: expect.stringMatching(REFERENCE) as unknown,
            received: true,
            demo: true,
        });
        expect(repo.create).toHaveBeenCalledWith({
            data: {
                id: receipt.reference,
                type: 'general',
                name: 'Ana Silva',
                email: 'ana.silva@example.com',
                phone: '+351 912 345 678',
                message: 'Secret message 42',
                preferredDate: null,
                showroom: null,
                consent: true,
                consentAt: NOW,
            },
            select: { id: true },
        });
    });

    it('a filled honeypot returns the same receipt shape and stores nothing', async () => {
        const { service, repo } = setup();
        const receipt = await service.submit(
            { ...general, consent: false, website: 'http://spam.example' },
            { ip: IP },
        );
        expect(Object.keys(receipt).sort()).toEqual([
            'demo',
            'received',
            'reference',
        ]);
        expect(receipt.reference).toMatch(REFERENCE);
        expect(repo.create).not.toHaveBeenCalled();
    });

    it('consent false is CONSENT_REQUIRED and stores nothing', async () => {
        const { service, repo } = setup();
        await expect(
            failure(service.submit({ ...general, consent: false }, {})),
        ).resolves.toMatchObject({ code: ErrorCode.CONSENT_REQUIRED });
        expect(repo.create).not.toHaveBeenCalled();
    });

    it.each([
        ['preferredDate', { preferredDate: '2026-12-10' }],
        ['showroom', { showroom: 'milan_studio' as const }],
    ])('rejects %s on a non-test-drive enquiry', async (path, extra) => {
        const { service } = setup();
        await expect(
            failure(service.submit({ ...general, ...extra }, {})),
        ).resolves.toMatchObject({
            code: ErrorCode.VALIDATION_FAILED,
            details: { fields: [expect.objectContaining({ path })] },
        });
    });

    it.each([
        ['today', '2026-11-29', false],
        ['tomorrow', '2026-11-30', true],
        ['one year ahead', '2027-11-29', true],
        ['a year and a day', '2027-11-30', false],
    ])('test-drive date %s (%s) accepted: %p', async (_, date, ok) => {
        const { service, repo } = setup();
        const error = await failure(service.submit(testDrive(date), {}));
        if (ok) {
            expect(error).toBeUndefined();
            expect(repo.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        preferredDate: new Date(`${date}T00:00:00.000Z`),
                        showroom: 'lisbon_atelier',
                    }) as unknown,
                }),
            );
        } else {
            expect(error).toMatchObject({
                code: ErrorCode.VALIDATION_FAILED,
                details: {
                    fields: [{ path: 'preferredDate', rule: 'dateWindow' }],
                },
            });
        }
    });

    it('normalises the build code and connects it', async () => {
        const { service, repo } = setup();
        await service.submit({ ...general, buildCode: ' av-7kq2m9xd ' }, {});
        expect(repo.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    build: { connect: { code: 'AV-7KQ2M9XD' } },
                }) as unknown,
            }),
        );
    });

    it('a malformed build code is VALIDATION_FAILED; an unknown one BUILD_NOT_FOUND', async () => {
        const { service, repo } = setup();
        await expect(
            failure(
                service.submit({ ...general, buildCode: 'AV-0000OOOO' }, {}),
            ),
        ).resolves.toMatchObject({ code: ErrorCode.VALIDATION_FAILED });

        repo.create.mockRejectedValue(
            new RepoError(
                'Failed to save the enquiry',
                HttpStatus.INTERNAL_SERVER_ERROR,
                new Prisma.PrismaClientKnownRequestError('missing', {
                    code: RECORD_NOT_FOUND,
                    clientVersion: 'test',
                }),
            ),
        );
        await expect(
            failure(
                service.submit({ ...general, buildCode: 'AV-22222222' }, {}),
            ),
        ).resolves.toMatchObject({ code: ErrorCode.BUILD_NOT_FOUND });
    });

    it('Q-PV-04: logs mask the email and never carry contact details, the message or the raw IP', async () => {
        const { service, logged } = setup();
        await service.submit(
            {
                ...general,
                message: 'see http://a.x http://b.x http://c.x www.d.x',
            },
            { ip: IP },
        );
        await service.submit({ ...general, website: 'filled' }, { ip: IP });

        const lines = logged().join('\n');
        expect(lines).toContain('a***@example.com');
        expect(lines).toContain('has 4 links');
        expect(lines).toContain('Honeypot');
        expect(lines).toContain(`ip=${hasher.ip(IP)}`);
        for (const secret of [
            general.email,
            general.name,
            '912 345 678',
            'http://a.x',
            IP,
        ]) {
            expect(lines).not.toContain(secret);
        }
    });
});
