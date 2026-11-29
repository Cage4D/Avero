import { HttpStatus } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Prisma } from '../../../../generated/prisma/client.js';
import { AssetStatus } from '../../../../generated/prisma/enums.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { RepoError } from '../../../common/errors/repo.error.js';
import type { AssetRepo } from '../../../common/repos/asset.repo.js';
import { AssetWarningCode } from '../../../common/enums/assets.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { UNIQUE_VIOLATION } from '../../../common/enums/prisma.js';
import { cursorKey, decodeCursor, encodeCursor } from '../../../lib/cursor.js';
import { AssetAdminService } from './asset-admin.service.js';

const SECRET = 'test-private-key';
const LIVE = { isLive: true } as const;
const KEY = cursorKey(SECRET);

const row = (id: string, createdAt: Date, overrides: object = {}) => ({
    id,
    model: { code: 'gt' },
    version: `2027.01.${id}`,
    status: AssetStatus.verified,
    isLive: false,
    variants: ['paint-obsidian-black'],
    missingCodes: [],
    extraVariants: [],
    warnings: [
        {
            code: AssetWarningCode.SIZE_BUDGET,
            tier: 'desktop',
            bytes: 2,
            budget: 1,
        },
    ],
    createdAt,
    files: [{ tier: 'desktop', url: 'u', bytes: 2, checksum: 'sha256:x' }],
    ...overrides,
});

const uniqueViolation = () =>
    new RepoError(
        'Failed to update asset version',
        HttpStatus.INTERNAL_SERVER_ERROR,
        new Prisma.PrismaClientKnownRequestError('duplicate', {
            code: UNIQUE_VIOLATION,
            clientVersion: 'test',
        }),
    );

const setup = (
    target: unknown = {
        modelId: 'm1',
        status: AssetStatus.verified,
        isLive: false,
    },
) => {
    const tx = {
        findUnique: jest.fn().mockResolvedValue(target),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest
            .fn()
            .mockResolvedValue(row('9', new Date(), { isLive: true })),
    };
    const transaction = jest.fn((fn: (q: typeof tx) => Promise<unknown>) =>
        fn(tx),
    );
    const findMany = jest.fn();
    const config = { getOrThrow: () => SECRET } as unknown as ConfigService;
    const service = new AssetAdminService(
        { transaction, findMany } as unknown as AssetRepo,
        config,
    );
    return { service, tx, transaction, findMany };
};

const errorOf = (promise: Promise<unknown>) =>
    promise.then(
        () => undefined,
        (e: unknown) => e as AppException,
    );

describe('AssetAdminService.goLive (E-36)', () => {
    it('unsets the current live version, then sets this one live with liveAt', async () => {
        const { service, tx } = setup();
        const result = await service.goLive('9', LIVE);

        expect(tx.updateMany).toHaveBeenCalledWith({
            where: { modelId: 'm1', isLive: true },
            data: { isLive: false },
        });
        expect(tx.update).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: '9' },
                data: { isLive: true, liveAt: expect.any(Date) as Date },
            }),
        );
        expect(result).toMatchObject({ id: '9', model: 'gt', isLive: true });
        expect(result).not.toHaveProperty('createdAt');
    });

    it('changes nothing for a version that is already live', async () => {
        const { service, tx } = setup({
            modelId: 'm1',
            status: AssetStatus.verified,
            isLive: true,
        });
        await service.goLive('9', LIVE);
        expect(tx.updateMany).not.toHaveBeenCalled();
        expect(tx.update).toHaveBeenCalledWith(
            expect.objectContaining({ data: {} }),
        );
    });

    it('answers 404 RESOURCE_NOT_FOUND for an unknown id', async () => {
        const error = await errorOf(setup(null).service.goLive('nope', LIVE));
        expect(error?.code).toBe(ErrorCode.RESOURCE_NOT_FOUND);
        expect(error?.getStatus()).toBe(HttpStatus.NOT_FOUND);
    });

    it.each([AssetStatus.pending, AssetStatus.flagged, AssetStatus.rejected])(
        'answers 422 ASSET_NOT_VERIFIED for a %s version',
        async (status) => {
            const { service, tx } = setup({
                modelId: 'm1',
                status,
                isLive: false,
            });
            const error = await errorOf(service.goLive('9', LIVE));
            expect(error?.code).toBe(ErrorCode.ASSET_NOT_VERIFIED);
            expect(error?.getStatus()).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
            expect(tx.updateMany).not.toHaveBeenCalled();
        },
    );

    it('retries once when a concurrent go-live wins the INV-08 index', async () => {
        const { service, transaction, tx } = setup();
        tx.update.mockRejectedValueOnce(uniqueViolation());
        await expect(service.goLive('9', LIVE)).resolves.toMatchObject({
            isLive: true,
        });
        expect(transaction).toHaveBeenCalledTimes(2);
    });

    it('gives up after one retry', async () => {
        const { service, transaction, tx } = setup();
        tx.update.mockRejectedValue(uniqueViolation());
        await expect(service.goLive('9', LIVE)).rejects.toBeInstanceOf(
            RepoError,
        );
        expect(transaction).toHaveBeenCalledTimes(2);
    });

    it('does not retry other failures', async () => {
        const { service, transaction, tx } = setup();
        tx.update.mockRejectedValue(new Error('connection lost'));
        await expect(service.goLive('9', LIVE)).rejects.toThrow(
            'connection lost',
        );
        expect(transaction).toHaveBeenCalledTimes(1);
    });
});

describe('AssetAdminService.list (E-35)', () => {
    const t0 = new Date('2026-11-29T10:00:00.000Z');
    const rows = [
        row('3', new Date(t0.getTime() + 2000)),
        row('2', new Date(t0.getTime() + 1000)),
        row('1', t0),
    ];

    it('returns a page newest first with a cursor at its last row', async () => {
        const { service, findMany } = setup();
        findMany.mockResolvedValue(rows);

        const page = await service.list({ modelCode: 'gt', limit: 2 });

        expect(findMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { model: { code: 'gt' } },
                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                take: 3,
            }),
        );
        expect(page.items.map((i) => i.id)).toEqual(['3', '2']);
        expect(page.items[0]).toMatchObject({
            model: 'gt',
            warnings: [{ code: AssetWarningCode.SIZE_BUDGET, tier: 'desktop' }],
        });
        expect(page.nextCursor).not.toBeNull();
        expect(decodeCursor(page.nextCursor ?? '', KEY)).toEqual({
            at: rows[1].createdAt,
            id: '2',
        });
    });

    it('ends with a null cursor on the last page', async () => {
        const { service, findMany } = setup();
        findMany.mockResolvedValue(rows.slice(2));
        const page = await service.list({ modelCode: 'gt', limit: 2 });
        expect(page.nextCursor).toBeNull();
    });

    it('continues after the cursor, breaking createdAt ties by id', async () => {
        const { service, findMany } = setup();
        findMany.mockResolvedValue([]);
        const cursor = encodeCursor({ at: t0, id: '2' }, KEY);

        await service.list({ modelCode: 'gt', limit: 2, cursor });

        expect(findMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    model: { code: 'gt' },
                    OR: [
                        { createdAt: { lt: t0 } },
                        { createdAt: t0, id: { lt: '2' } },
                    ],
                },
            }),
        );
    });

    it('answers 400 VALIDATION_FAILED for a tampered cursor', async () => {
        const { service, findMany } = setup();
        const cursor = encodeCursor(
            { at: t0, id: '2' },
            cursorKey('other-key'),
        );
        const error = await errorOf(
            service.list({ modelCode: 'gt', limit: 2, cursor }),
        );
        expect(error?.code).toBe(ErrorCode.VALIDATION_FAILED);
        expect(error?.details).toEqual({
            fields: [
                {
                    path: 'cursor',
                    rule: 'isCursor',
                    message: 'cursor is invalid',
                },
            ],
        });
        expect(findMany).not.toHaveBeenCalled();
    });
});
