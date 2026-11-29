import type { ConfigService } from '@nestjs/config';
import type { BuildRepo } from '../../../common/repos/build.repo.js';
import type { EnquiryRepo } from '../../../common/repos/enquiry.repo.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { EnquiryAdminService } from './enquiry-admin.service.js';
import type { EnquiryDetailRow } from './dto/index.js';

const ID = 'cm4x9k2l40000abcd1234efgh';
const AUTHOR = 'admin-1';

const detailRow: EnquiryDetailRow = {
    id: ID,
    type: 'test_drive',
    status: 'contacted',
    name: 'Ana Silva',
    email: 'ana@example.com',
    preferredDate: new Date('2027-03-14T00:00:00.000Z'),
    showroom: 'lisbon_atelier',
    createdAt: new Date('2026-11-29T10:00:00.000Z'),
    updatedAt: new Date('2026-11-29T11:00:00.000Z'),
    consentAt: new Date('2026-11-29T10:00:00.000Z'),
    phone: null,
    message: 'Hello',
    build: null,
    _count: { notes: 0 },
    notes: [],
};

const setup = (current: { status: string; type: string } | null) => {
    const tx = {
        findUnique: jest
            .fn()
            .mockResolvedValueOnce(current)
            .mockResolvedValue(detailRow),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        createNote: jest.fn().mockResolvedValue({ id: 'note-1' }),
    };
    const enquiries = {
        transaction: jest.fn((fn: (q: typeof tx) => Promise<unknown>) =>
            fn(tx),
        ),
    };
    const builds = { currentRulesVersion: jest.fn().mockResolvedValue(3) };
    const config = { getOrThrow: () => 'test-secret' };
    const service = new EnquiryAdminService(
        enquiries as unknown as EnquiryRepo,
        builds as unknown as BuildRepo,
        config as unknown as ConfigService,
    );
    return { service, tx };
};

const failure = (promise: Promise<unknown>) =>
    promise.then(
        () => undefined,
        (e: unknown) => e,
    );

describe('EnquiryAdminService.update (S-09, E-18)', () => {
    it('moves the status with a conditional update and appends the note with its author', async () => {
        const { service, tx } = setup({ status: 'new', type: 'general' });
        const result = await service.update(
            ID,
            { status: 'contacted', note: 'Called.' },
            AUTHOR,
        );

        expect(tx.updateMany).toHaveBeenCalledWith({
            where: { id: ID, status: 'new' },
            data: { status: 'contacted' },
        });
        expect(tx.createNote).toHaveBeenCalledWith({
            data: { enquiryId: ID, authorId: AUTHOR, body: 'Called.' },
            select: { id: true },
        });
        expect(result).toMatchObject({ id: ID, preferredDate: '2027-03-14' });
    });

    it('a note alone changes no status', async () => {
        const { service, tx } = setup({ status: 'new', type: 'general' });
        await service.update(ID, { note: 'Left a voicemail.' }, AUTHOR);
        expect(tx.updateMany).not.toHaveBeenCalled();
        expect(tx.createNote).toHaveBeenCalled();
    });

    it('an unknown id is ENQUIRY_NOT_FOUND', async () => {
        const { service } = setup(null);
        await expect(
            failure(service.update(ID, { note: 'x' }, AUTHOR)),
        ).resolves.toMatchObject({ code: ErrorCode.ENQUIRY_NOT_FOUND });
    });

    it('a stale expectedStatus is CONFLICT before anything is written', async () => {
        const { service, tx } = setup({ status: 'contacted', type: 'general' });
        await expect(
            failure(
                service.update(
                    ID,
                    { status: 'closed', expectedStatus: 'new' },
                    AUTHOR,
                ),
            ),
        ).resolves.toMatchObject({ code: ErrorCode.CONFLICT });
        expect(tx.updateMany).not.toHaveBeenCalled();
        expect(tx.createNote).not.toHaveBeenCalled();
    });

    it.each([
        ['scheduled on a general enquiry', 'general', 'contacted', 'scheduled'],
        ['backwards', 'test_drive', 'contacted', 'new'],
        ['the same status', 'general', 'new', 'new'],
    ] as const)(
        '%s is INVALID_STATUS_TRANSITION',
        async (_, type, from, to) => {
            const { service, tx } = setup({ status: from, type });
            await expect(
                failure(service.update(ID, { status: to, note: 'n' }, AUTHOR)),
            ).resolves.toMatchObject({
                code: ErrorCode.INVALID_STATUS_TRANSITION,
                details: { from, to },
            });
            expect(tx.createNote).not.toHaveBeenCalled();
        },
    );

    it('a lost race (0 rows updated) is CONFLICT and adds no note', async () => {
        const { service, tx } = setup({ status: 'new', type: 'general' });
        tx.updateMany.mockResolvedValue({ count: 0 });
        await expect(
            failure(
                service.update(ID, { status: 'closed', note: 'n' }, AUTHOR),
            ),
        ).resolves.toMatchObject({ code: ErrorCode.CONFLICT });
        expect(tx.createNote).not.toHaveBeenCalled();
    });
});
