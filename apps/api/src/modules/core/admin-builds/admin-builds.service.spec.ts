import type { ConfigService } from '@nestjs/config';
import type { Clock } from '../../../common/clock/clock.js';
import type { BuildRepo } from '../../../common/repos/build.repo.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { cursorKey, decodeCursor, encodeCursor } from '../../../lib/cursor.js';
import { utcDate } from '../../../lib/date-window.js';
import { AdminBuildsService } from './admin-builds.service.js';

const SECRET = 'test-private-key';
const NOW = new Date('2027-03-01T15:30:00.000Z');

const buildRow = (id: string, createdAt: Date, enquiries = 0) => ({
    id,
    code: `AV-${id}`,
    trimCode: 'gt-launch-edition',
    selectedOptionCodes: ['paint-obsidian-black'],
    includedOptionCodes: [],
    basePrice: 100,
    optionsPrice: 0,
    totalPrice: 100,
    currency: 'EUR',
    rulesVersion: 2,
    createdAt,
    trim: { model: { code: 'gt' } },
    _count: { enquiries },
});

const setup = () => {
    const listForAdmin = jest.fn().mockResolvedValue([]);
    const countPopularOptions = jest
        .fn()
        .mockResolvedValue([
            { total: 0, category: null, code: null, name: null, count: null },
        ]);
    const currentRulesVersion = jest.fn().mockResolvedValue(3);
    const clock: Clock = { now: () => NOW };
    const service = new AdminBuildsService(
        {
            listForAdmin,
            countPopularOptions,
            currentRulesVersion,
        } as unknown as BuildRepo,
        { getOrThrow: () => SECRET } as unknown as ConfigService,
        clock,
    );
    return { service, listForAdmin, countPopularOptions, currentRulesVersion };
};

const codeOf = (promise: Promise<unknown>) =>
    promise.then(
        () => undefined,
        (e: { code?: string }) => e.code,
    );

describe('AdminBuildsService.list (E-19)', () => {
    const t0 = new Date('2027-02-01T10:00:00.000Z');

    it('maps through the E-05 mapper, adds enquiryCount, and pages by cursor', async () => {
        const { service, listForAdmin, currentRulesVersion } = setup();
        listForAdmin.mockResolvedValue([
            buildRow('3', new Date(t0.getTime() + 2000), 2),
            buildRow('2', new Date(t0.getTime() + 1000), 1),
            buildRow('1', t0),
        ]);

        const page = await service.list({
            limit: 2,
            trim: 'gt-launch-edition',
        });

        expect(listForAdmin).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    trim: { code: 'gt-launch-edition' },
                    createdAt: { gte: undefined, lt: undefined },
                },
                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                take: 3,
            }),
        );
        expect(currentRulesVersion).toHaveBeenCalledTimes(1);
        expect(page.items).toHaveLength(2);
        expect(page.items[0]).toMatchObject({
            code: 'AV-3',
            model: 'gt',
            trim: 'gt-launch-edition',
            outdated: true,
            enquiryCount: 2,
        });
        expect(page.items[0]).not.toHaveProperty('id');
        expect(decodeCursor(page.nextCursor ?? '', cursorKey(SECRET))).toEqual({
            at: new Date(t0.getTime() + 1000),
            id: '2',
        });
    });

    it('applies the date window and continues after a cursor', async () => {
        const { service, listForAdmin } = setup();
        const cursor = encodeCursor({ at: t0, id: '5' }, cursorKey(SECRET));
        const page = await service.list({
            limit: 20,
            from: '2027-01-01',
            to: '2027-02-01',
            cursor,
        });
        expect(page).toEqual({ items: [], nextCursor: null });
        expect(listForAdmin).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    createdAt: {
                        gte: utcDate('2027-01-01'),
                        lt: utcDate('2027-02-01'),
                    },
                    OR: [
                        { createdAt: { lt: t0 } },
                        { createdAt: t0, id: { lt: '5' } },
                    ],
                },
            }),
        );
    });

    it('refuses a tampered cursor and a reversed window with VALIDATION_FAILED', async () => {
        const { service, listForAdmin } = setup();
        await expect(
            codeOf(service.list({ limit: 2, cursor: 'nope' })),
        ).resolves.toBe(ErrorCode.VALIDATION_FAILED);
        await expect(
            codeOf(
                service.list({
                    limit: 2,
                    from: '2027-02-01',
                    to: '2027-02-01',
                }),
            ),
        ).resolves.toBe(ErrorCode.VALIDATION_FAILED);
        expect(listForAdmin).not.toHaveBeenCalled();
    });
});

describe('AdminBuildsService.popularOptions (E-20)', () => {
    it('defaults to the last 30 UTC days and echoes dates', async () => {
        const { service, countPopularOptions } = setup();
        const result = await service.popularOptions({
            categories: ['paint', 'wheels'],
            top: 5,
        });
        expect(countPopularOptions).toHaveBeenCalledWith({
            from: utcDate('2027-01-31'),
            to: utcDate('2027-03-02'),
            categories: ['paint', 'wheels'],
            top: 5,
        });
        expect(result).toEqual({
            from: '2027-01-31',
            to: '2027-03-02',
            totalBuilds: 0,
            categories: [
                { category: 'paint', options: [] },
                { category: 'wheels', options: [] },
            ],
        });
    });

    it.each([
        ['a reversed window', { from: '2027-03-01', to: '2027-02-01' }],
        ['an empty window', { from: '2027-02-01', to: '2027-02-01' }],
        ['a window over 366 days', { from: '2025-01-01', to: '2026-01-03' }],
    ])('refuses %s with VALIDATION_FAILED', async (_, window) => {
        const { service, countPopularOptions } = setup();
        await expect(
            codeOf(
                service.popularOptions({
                    ...window,
                    categories: ['paint'],
                    top: 5,
                }),
            ),
        ).resolves.toBe(ErrorCode.VALIDATION_FAILED);
        expect(countPopularOptions).not.toHaveBeenCalled();
    });

    it('accepts exactly 366 days', async () => {
        const { service } = setup();
        await expect(
            service.popularOptions({
                from: '2024-01-01',
                to: '2025-01-01',
                categories: ['paint'],
                top: 5,
            }),
        ).resolves.toMatchObject({ from: '2024-01-01', to: '2025-01-01' });
    });
});
