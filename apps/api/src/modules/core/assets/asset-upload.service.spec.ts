import { ModelStatus } from '../../../../generated/prisma/enums.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { StorageError } from '../../../common/errors/storage.error.js';
import type { AssetRepo } from '../../../common/repos/asset.repo.js';
import type { BlobClient } from '../../../common/storage/blob.client.js';
import {
    UPLOAD_MAX_BYTES,
    UploadHttpMethod,
    UploadTier,
} from '../../../common/enums/assets.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { AssetUploadService } from './asset-upload.service.js';
import type { CreateUploadTokenDto } from './dto/index.js';

const NOW = new Date('2026-11-29T12:00:00.000Z');
const FIFTEEN_MINUTES_MS = 15 * 60_000;
const UPLOAD_URL =
    'https://vercel.com/api/blob/?pathname=gt%2F2027.01.3%2Fgt-desktop.glb';

const REQUEST: CreateUploadTokenDto = {
    modelCode: 'gt',
    version: '2027.01.3',
    tier: UploadTier.desktop,
    fileName: 'gt-desktop.glb',
    bytes: 13_800_000,
};

interface Setup {
    model?: unknown;
    configured?: boolean;
    presign?: jest.Mock;
}

const setup = ({
    model = { status: ModelStatus.live, assets: [] },
    configured = true,
    presign = jest.fn().mockResolvedValue({
        uploadUrl: UPLOAD_URL,
        expiresAt: new Date(NOW.getTime() + FIFTEEN_MINUTES_MS),
    }),
}: Setup = {}) => {
    const findModel = jest.fn().mockResolvedValue(model);
    const blob: Pick<BlobClient, 'configured' | 'presignUpload'> = {
        configured,
        presignUpload: presign,
    };
    const service = new AssetUploadService(
        { findModel } as unknown as AssetRepo,
        blob as unknown as BlobClient,
        { now: () => NOW },
    );
    return { service, findModel, presign };
};

const codeOf = (error: unknown) =>
    error instanceof AppException ? error.code : error;

describe('AssetUploadService.createToken (E-33)', () => {
    it('grants one path, the tier content types, 50 MB and 15 minutes (S-16, I-03)', async () => {
        const { service, presign, findModel } = setup();
        await expect(service.createToken(REQUEST)).resolves.toEqual({
            pathname: 'gt/2027.01.3/gt-desktop.glb',
            uploadUrl: UPLOAD_URL,
            method: UploadHttpMethod.PUT,
            expiresAt: new Date(NOW.getTime() + FIFTEEN_MINUTES_MS),
            maxBytes: UPLOAD_MAX_BYTES,
            allowedContentTypes: ['model/gltf-binary'],
        });
        expect(presign).toHaveBeenCalledWith({
            pathname: 'gt/2027.01.3/gt-desktop.glb',
            allowedContentTypes: ['model/gltf-binary'],
            maximumSizeInBytes: 52_428_800,
            validUntil: NOW.getTime() + FIFTEEN_MINUTES_MS,
            cacheControlMaxAge: 31_536_000,
        });
        expect(findModel).toHaveBeenCalledWith({
            where: { code: 'gt' },
            select: {
                status: true,
                assets: {
                    where: { version: '2027.01.3' },
                    select: { id: true },
                },
            },
        });
    });

    it('scopes the environment HDR to the same version folder', async () => {
        const { service } = setup();
        await expect(
            service.createToken({
                ...REQUEST,
                tier: UploadTier.environment,
                fileName: 'gt-environment.hdr',
            }),
        ).resolves.toMatchObject({
            pathname: 'gt/2027.01.3/gt-environment.hdr',
            allowedContentTypes: [
                'image/vnd.radiance',
                'application/octet-stream',
            ],
        });
    });

    it('refuses a file name the tier does not accept, naming the allowed ones', async () => {
        const { service, findModel } = setup();
        const error = await service
            .createToken({ ...REQUEST, fileName: 'gt-mobile.glb' })
            .catch((e: unknown) => e);
        expect(codeOf(error)).toBe(ErrorCode.VALIDATION_FAILED);
        expect(error).toMatchObject({
            details: {
                fields: [
                    {
                        path: 'fileName',
                        rule: 'uploadFileName',
                        message: 'fileName must be gt-desktop.glb',
                    },
                ],
            },
        });
        expect(findModel).not.toHaveBeenCalled();
    });

    it.each([
        ['an unknown model', null, ErrorCode.MODEL_NOT_FOUND],
        [
            'a teaser model',
            { status: ModelStatus.teaser, assets: [] },
            ErrorCode.MODEL_NOT_CONFIGURABLE,
        ],
        [
            'a version label already used',
            { status: ModelStatus.live, assets: [{ id: 'v1' }] },
            ErrorCode.VERSION_TAKEN,
        ],
    ])('refuses %s without presigning', async (_, model, code) => {
        const { service, presign } = setup({ model });
        const error = await service
            .createToken(REQUEST)
            .catch((e: unknown) => e);
        expect(codeOf(error)).toBe(code);
        expect(presign).not.toHaveBeenCalled();
    });

    it('answers SERVICE_UNAVAILABLE when no store is configured, before any query', async () => {
        const { service, findModel } = setup({ configured: false });
        const error = await service
            .createToken(REQUEST)
            .catch((e: unknown) => e);
        expect(codeOf(error)).toBe(ErrorCode.SERVICE_UNAVAILABLE);
        expect(findModel).not.toHaveBeenCalled();
    });

    it('answers SERVICE_UNAVAILABLE when the Blob API fails', async () => {
        const presign = jest
            .fn()
            .mockRejectedValue(new StorageError('down', { cause: 'timeout' }));
        const error = await setup({ presign })
            .service.createToken(REQUEST)
            .catch((e: unknown) => e);
        expect(codeOf(error)).toBe(ErrorCode.SERVICE_UNAVAILABLE);
    });

    it('rethrows anything that is not a storage failure', async () => {
        const presign = jest.fn().mockRejectedValue(new TypeError('bug'));
        await expect(
            setup({ presign }).service.createToken(REQUEST),
        ).rejects.toBeInstanceOf(TypeError);
    });
});
