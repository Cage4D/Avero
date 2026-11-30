import { HttpStatus } from '@nestjs/common';
import { ModelStatus } from '../../../../generated/prisma/enums.js';
import { AppException } from '../../../common/errors/app.exception.js';
import type { AssetRepo } from '../../../common/repos/asset.repo.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { manifestEtag } from '../../../lib/etag.js';
import { AssetManifestService } from './asset-manifest.service.js';

const CDN = 'https://cdn.avero.example/gt/2027.01.3';

const file = (tier: string, bytes: number) => ({
    tier,
    url: `${CDN}/gt-${tier}.glb`,
    bytes,
    contentType: 'model/gltf-binary',
});

const liveVersion = (
    files = [file('desktop', 13_800_000), file('mobile', 5_400_000)],
) => ({
    version: '2027.01.3',
    environmentUrl: 'https://cdn.avero.example/env/studio-2k.hdr',
    variants: ['paint-obsidian-black', 'wheel-21-carbon'],
    files,
});

const setup = (model: unknown) => {
    const findModel = jest.fn().mockResolvedValue(model);
    const set = jest.fn();
    const service = new AssetManifestService(
        { findModel } as unknown as AssetRepo,
        { set },
    );
    return { service, findModel, set };
};

const errorOf = (promise: Promise<unknown>) =>
    promise.then(
        () => undefined,
        (e: unknown) => e as AppException,
    );

describe('AssetManifestService.findManifest (S-15)', () => {
    it('shapes the live version by tier and sets the manifest ETag', async () => {
        const { service, findModel, set } = setup({
            code: 'gt',
            status: ModelStatus.live,
            assets: [
                liveVersion([
                    file('desktop', 13_800_000),
                    file('mobile', 5_400_000),
                    file('poster', 2_600_000),
                ]),
            ],
        });

        await expect(service.findManifest('gt')).resolves.toEqual({
            model: 'gt',
            version: '2027.01.3',
            tiers: {
                desktop: {
                    url: `${CDN}/gt-desktop.glb`,
                    bytes: 13_800_000,
                    contentType: 'model/gltf-binary',
                },
                mobile: {
                    url: `${CDN}/gt-mobile.glb`,
                    bytes: 5_400_000,
                    contentType: 'model/gltf-binary',
                },
                poster: {
                    url: `${CDN}/gt-poster.glb`,
                    bytes: 2_600_000,
                    contentType: 'model/gltf-binary',
                },
            },
            environment: 'https://cdn.avero.example/env/studio-2k.hdr',
            variants: ['paint-obsidian-black', 'wheel-21-carbon'],
        });
        expect(findModel).toHaveBeenCalledWith(
            expect.objectContaining({ where: { code: 'gt' } }),
        );
        expect(set).toHaveBeenCalledWith(
            manifestEtag({ model: 'gt', version: '2027.01.3' }),
        );
    });

    it('leaves the poster out when the version has none', async () => {
        const { service } = setup({
            code: 'gt',
            status: ModelStatus.live,
            assets: [liveVersion()],
        });
        const { tiers } = await service.findManifest('gt');
        expect(tiers.poster).toBeUndefined();
    });

    it.each([
        [
            'an unknown model',
            null,
            ErrorCode.MODEL_NOT_FOUND,
            HttpStatus.NOT_FOUND,
        ],
        [
            'a teaser (Q-RE-20)',
            { code: 'rs', status: ModelStatus.teaser, assets: [] },
            ErrorCode.MODEL_NOT_CONFIGURABLE,
            HttpStatus.CONFLICT,
        ],
        [
            'a model with no live version',
            { code: 'gt', status: ModelStatus.live, assets: [] },
            ErrorCode.ASSET_NOT_PUBLISHED,
            HttpStatus.NOT_FOUND,
        ],
    ])('refuses %s', async (_, model, code, status) => {
        const { service, set } = setup(model);
        const error = await errorOf(service.findManifest('gt'));
        expect(error).toBeInstanceOf(AppException);
        expect(error?.code).toBe(code);
        expect(error?.getStatus()).toBe(status);
        expect(set).not.toHaveBeenCalled();
    });

    it('fails loudly on a live version without a GLB tier', async () => {
        const { service } = setup({
            code: 'gt',
            status: ModelStatus.live,
            assets: [liveVersion([file('desktop', 1)])],
        });
        await expect(service.findManifest('gt')).rejects.toThrow(/mobile/);
    });
});
