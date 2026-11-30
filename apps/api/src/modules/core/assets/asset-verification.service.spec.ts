import { AssetTier } from '../../../../generated/prisma/enums.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { StorageError } from '../../../common/errors/storage.error.js';
import type { AssetRepo } from '../../../common/repos/asset.repo.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import type { AssetFileInspector } from './asset-file.inspector.js';
import { AssetVerificationService } from './asset-verification.service.js';
import type { RegisterAssetVersionDto } from './dto/index.js';

const BASE = 'https://h/gt/2027.01.3';
const INPUT: RegisterAssetVersionDto = {
    modelCode: 'gt',
    version: '2027.01.3',
    files: {
        desktop: { url: `${BASE}/gt-desktop.glb`, bytes: 100 },
        mobile: { url: `${BASE}/gt-mobile.glb`, bytes: 50 },
        poster: { url: `${BASE}/gt-poster.webp`, bytes: 10 },
    },
    environmentUrl: `${BASE}/gt-environment.hdr`,
};

const checked = (url: string, bytes: number, contentType: string) => ({
    url,
    bytes,
    checksum: `sha256:${bytes}`,
    contentType,
});

const setup = (variants: { desktop: string[]; mobile: string[] }) => {
    const inspector = {
        glb: jest.fn((tier: 'desktop' | 'mobile', url: string, bytes: number) =>
            Promise.resolve({
                ...checked(url, bytes, 'model/gltf-binary'),
                variants: variants[tier],
            }),
        ),
        file: jest.fn((_tier: string, url: string, bytes: number) =>
            Promise.resolve(checked(url, bytes, 'image/webp')),
        ),
        assertEnvironment: jest.fn().mockResolvedValue(undefined),
    };
    const findOptions = jest
        .fn()
        .mockResolvedValue([{ code: 'paint-black' }, { code: 'wheel-20' }]);
    const service = new AssetVerificationService(
        { findOptions } as unknown as AssetRepo,
        inspector as unknown as AssetFileInspector,
    );
    return { service, inspector, findOptions };
};

describe('AssetVerificationService (S-16 steps 3–7)', () => {
    it('verifies, and lists the D-12 rows with tiers, checksums and stored types', async () => {
        const { service, inspector } = setup({
            desktop: ['paint-black', 'wheel-20'],
            mobile: ['wheel-20', 'paint-black'],
        });
        const result = await service.verify(INPUT);
        expect(result).toMatchObject({
            verified: true,
            variants: ['paint-black', 'wheel-20'],
            missingCodes: [],
        });
        expect(result.files).toEqual([
            {
                tier: AssetTier.desktop,
                ...checked(INPUT.files.desktop.url, 100, 'model/gltf-binary'),
            },
            {
                tier: AssetTier.mobile,
                ...checked(INPUT.files.mobile.url, 50, 'model/gltf-binary'),
            },
            {
                tier: AssetTier.poster,
                ...checked(`${BASE}/gt-poster.webp`, 10, 'image/webp'),
            },
        ]);
        expect(inspector.assertEnvironment).toHaveBeenCalledWith(
            INPUT.environmentUrl,
            expect.any(AbortSignal),
        );
    });

    it('expects only 3D-rendered options sold on the model (S-16 step 5)', async () => {
        const { service, findOptions } = setup({ desktop: [], mobile: [] });
        await service.verify(INPUT);
        expect(findOptions).toHaveBeenCalledWith({
            where: {
                category: { rendersIn3d: true },
                trims: { some: { trim: { model: { code: 'gt' } } } },
            },
            select: { code: true },
        });
    });

    it('rejects when a code is missing on the mobile GLB (I-14 rule 2)', async () => {
        const { service } = setup({
            desktop: ['paint-black', 'wheel-20'],
            mobile: ['paint-black'],
        });
        await expect(service.verify(INPUT)).resolves.toMatchObject({
            verified: false,
            missingCodes: ['wheel-20'],
        });
    });

    it('skips the poster when none is registered', async () => {
        const { service, inspector } = setup({ desktop: [], mobile: [] });
        const { files } = await service.verify({
            ...INPUT,
            files: { desktop: INPUT.files.desktop, mobile: INPUT.files.mobile },
        });
        expect(inspector.file).not.toHaveBeenCalled();
        expect(files.map((f) => f.tier)).toEqual([
            AssetTier.desktop,
            AssetTier.mobile,
        ]);
    });

    it('answers SERVICE_UNAVAILABLE when storage fails, and rethrows anything else', async () => {
        const down = setup({ desktop: [], mobile: [] });
        down.inspector.glb.mockRejectedValueOnce(new StorageError('down'));
        const error = await down.service.verify(INPUT).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(AppException);
        expect(error).toMatchObject({ code: ErrorCode.SERVICE_UNAVAILABLE });

        const bug = setup({ desktop: [], mobile: [] });
        bug.inspector.glb.mockRejectedValueOnce(new TypeError('bug'));
        await expect(bug.service.verify(INPUT)).rejects.toBeInstanceOf(
            TypeError,
        );
    });
});
