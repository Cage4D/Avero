import { HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client.js';
import {
    AssetStatus,
    AssetTier,
    ModelStatus,
} from '../../../../generated/prisma/enums.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { RepoError } from '../../../common/errors/repo.error.js';
import type { AssetRepo } from '../../../common/repos/asset.repo.js';
import type { BlobClient } from '../../../common/storage/blob.client.js';
import { ASSET_REJECTED_EVENT } from '../../../common/enums/assets.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { UNIQUE_VIOLATION } from '../../../common/enums/prisma.js';
import { AssetRegisterService } from './asset-register.service.js';
import type {
    AssetVerificationService,
    Verification,
} from './asset-verification.service.js';
import type { RegisterAssetVersionDto } from './dto/index.js';

const HOST = 'abc123.public.blob.vercel-storage.com';
const BASE = `https://${HOST}/gt/2027.01.3`;

const INPUT: RegisterAssetVersionDto = {
    modelCode: 'gt',
    version: '2027.01.3',
    files: {
        desktop: { url: `${BASE}/gt-desktop.glb`, bytes: 13_800_000 },
        mobile: { url: `${BASE}/gt-mobile.glb`, bytes: 5_400_000 },
    },
    environmentUrl: `${BASE}/gt-environment.hdr`,
};

const stored = (overrides: object = {}) => ({
    id: 'v1',
    model: { code: 'gt' },
    version: '2027.01.3',
    status: AssetStatus.verified,
    isLive: false,
    variants: ['paint-black'],
    missingCodes: [],
    extraVariants: [],
    warnings: [],
    createdAt: new Date('2026-11-30T12:00:00Z'),
    environmentUrl: INPUT.environmentUrl,
    files: [
        {
            tier: AssetTier.desktop,
            url: INPUT.files.desktop.url,
            bytes: 13_800_000,
            checksum: 'sha256:d',
        },
        {
            tier: AssetTier.mobile,
            url: INPUT.files.mobile.url,
            bytes: 5_400_000,
            checksum: 'sha256:m',
        },
    ],
    ...overrides,
});

const verification = (verified: boolean): Verification => ({
    verified,
    variants: ['paint-black'],
    missingCodes: verified ? [] : ['paint-red', 'wheel-20'],
    extraVariants: [],
    warnings: [],
    files: [
        {
            tier: AssetTier.desktop,
            url: INPUT.files.desktop.url,
            bytes: 13_800_000,
            checksum: 'sha256:d',
            contentType: 'model/gltf-binary',
        },
        {
            tier: AssetTier.mobile,
            url: INPUT.files.mobile.url,
            bytes: 5_400_000,
            checksum: 'sha256:m',
            contentType: 'model/gltf-binary',
        },
    ],
});

const uniqueViolation = () =>
    new RepoError(
        'Failed to create asset version',
        HttpStatus.INTERNAL_SERVER_ERROR,
        new Prisma.PrismaClientKnownRequestError('duplicate', {
            code: UNIQUE_VIOLATION,
            clientVersion: 'test',
        }),
    );

const liveModel = (assets: unknown[] = []) => ({
    id: 'm1',
    status: ModelStatus.live,
    assets,
});

interface Setup {
    models?: unknown[];
    host?: string | null;
    verified?: boolean;
    create?: jest.Mock;
}

const setup = ({
    models = [liveModel()],
    host = HOST,
    verified = true,
    create = jest
        .fn()
        .mockImplementation(({ data }: { data: { status: AssetStatus } }) =>
            Promise.resolve(stored({ status: data.status })),
        ),
}: Setup = {}) => {
    const findModel = jest.fn();
    for (const model of models) findModel.mockResolvedValueOnce(model);
    const verify = jest.fn().mockResolvedValue(verification(verified));
    const service = new AssetRegisterService(
        { findModel, create } as unknown as AssetRepo,
        { publicHost: host ?? undefined } as unknown as BlobClient,
        { verify } as unknown as AssetVerificationService,
    );
    return { service, findModel, create, verify };
};

const failure = (promise: Promise<unknown>) =>
    promise.then(
        () => {
            throw new Error('expected a failure');
        },
        (error: unknown) => error,
    );
const codeOf = (error: unknown) =>
    error instanceof AppException ? error.code : error;

describe('AssetRegisterService (E-34, S-16, OD-05)', () => {
    let warn: jest.SpyInstance;
    beforeEach(() => {
        warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    });
    afterEach(() => warn.mockRestore());

    it('records a verified version with its files in one insert (201)', async () => {
        const { service, create } = setup();
        const result = await service.register(INPUT, 'admin-1');
        expect(result.created).toBe(true);
        expect(result.version).toMatchObject({ status: AssetStatus.verified });
        expect(create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    status: AssetStatus.verified,
                    version: '2027.01.3',
                    environmentUrl: INPUT.environmentUrl,
                    createdBy: { connect: { id: 'admin-1' } },
                    files: { create: verification(true).files },
                }) as object,
            }),
        );
        expect(warn).not.toHaveBeenCalledWith(
            expect.objectContaining({ event: ASSET_REJECTED_EVENT }),
        );
    });

    it('records missing codes as rejected and logs the I-13 event (Q-OB-04)', async () => {
        const { service, create } = setup({ verified: false });
        const result = await service.register(INPUT, 'admin-1');
        expect(result.version.status).toBe(AssetStatus.rejected);
        expect(create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    status: AssetStatus.rejected,
                    missingCodes: ['paint-red', 'wheel-20'],
                }) as object,
            }),
        );
        expect(warn).toHaveBeenCalledWith({
            event: ASSET_REJECTED_EVENT,
            model: 'gt',
            version: '2027.01.3',
            missingCount: 2,
            missingCodes: ['paint-red', 'wheel-20'],
        });
    });

    it('answers an identical replay with the stored version and no new work (200)', async () => {
        const { service, verify, create } = setup({
            models: [liveModel([stored()])],
        });
        const result = await service.register(
            {
                ...INPUT,
                files: {
                    mobile: INPUT.files.mobile,
                    desktop: INPUT.files.desktop,
                },
            },
            'admin-1',
        );
        expect(result).toMatchObject({ created: false, version: { id: 'v1' } });
        expect(verify).not.toHaveBeenCalled();
        expect(create).not.toHaveBeenCalled();
    });

    it('is VERSION_TAKEN when the label exists with other files', async () => {
        const { service, verify } = setup({ models: [liveModel([stored()])] });
        const error = await failure(
            service.register(
                {
                    ...INPUT,
                    files: {
                        ...INPUT.files,
                        mobile: { ...INPUT.files.mobile, bytes: 1 },
                    },
                },
                'admin-1',
            ),
        );
        expect(codeOf(error)).toBe(ErrorCode.VERSION_TAKEN);
        expect(verify).not.toHaveBeenCalled();
    });

    it('treats losing a race on the label as a replay', async () => {
        const create = jest.fn().mockRejectedValue(uniqueViolation());
        const { service } = setup({
            models: [liveModel(), liveModel([stored()])],
            create,
        });
        await expect(service.register(INPUT, 'admin-1')).resolves.toMatchObject(
            {
                created: false,
            },
        );
    });

    it.each([
        ['an unknown model', [null], ErrorCode.MODEL_NOT_FOUND],
        [
            'a teaser model',
            [{ ...liveModel(), status: ModelStatus.teaser }],
            ErrorCode.MODEL_NOT_CONFIGURABLE,
        ],
    ])('refuses %s', async (_, models, code) => {
        const { service, verify } = setup({ models });
        expect(codeOf(await failure(service.register(INPUT, 'a')))).toBe(code);
        expect(verify).not.toHaveBeenCalled();
    });

    it('refuses a URL outside the issued path before any query (Q-SE-13)', async () => {
        const { service, findModel } = setup();
        const error = await failure(
            service.register(
                {
                    ...INPUT,
                    environmentUrl: `https://${HOST}/env/studio-2k.hdr`,
                },
                'a',
            ),
        );
        expect(codeOf(error)).toBe(ErrorCode.ASSET_URL_INVALID);
        expect(error).toMatchObject({ details: { field: 'environmentUrl' } });
        expect(findModel).not.toHaveBeenCalled();
    });

    it('answers SERVICE_UNAVAILABLE when no store is configured', async () => {
        const { service } = setup({ host: null });
        expect(codeOf(await failure(service.register(INPUT, 'a')))).toBe(
            ErrorCode.SERVICE_UNAVAILABLE,
        );
    });
});
