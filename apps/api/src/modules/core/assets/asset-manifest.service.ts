import { Injectable } from '@nestjs/common';
import { AssetTier, ModelStatus } from '../../../../generated/prisma/enums.js';
import { EtagContext } from '../../../common/cache/etag-context.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { AssetRepo } from '../../../common/repos/asset.repo.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import {
    MODEL_NOT_CONFIGURABLE,
    MODEL_NOT_FOUND,
} from '../../../common/enums/catalogue.js';
import {
    ASSET_NOT_PUBLISHED,
    LIVE_ASSET_INCOMPLETE,
} from '../../../common/enums/assets.js';
import { manifestEtag } from '../../../lib/etag.js';
import {
    manifestModelSelect,
    type AssetManifestDto,
    type AssetTierFileDto,
} from './dto/index.js';

type LiveFile = { tier: AssetTier } & AssetTierFileDto;

/** S-15: the live 3D asset manifest of a model, with its ETag. */
@Injectable()
export class AssetManifestService {
    constructor(
        private readonly assetRepo: AssetRepo,
        private readonly etag: EtagContext,
    ) {}

    async findManifest(code: string): Promise<AssetManifestDto> {
        const model = await this.assetRepo.findModel({
            where: { code },
            select: manifestModelSelect,
        });
        if (!model) {
            throw new AppException(ErrorCode.MODEL_NOT_FOUND, MODEL_NOT_FOUND);
        }
        if (model.status !== ModelStatus.live) {
            throw new AppException(
                ErrorCode.MODEL_NOT_CONFIGURABLE,
                MODEL_NOT_CONFIGURABLE,
            );
        }
        const [live] = model.assets;
        if (!live) {
            throw new AppException(
                ErrorCode.ASSET_NOT_PUBLISHED,
                ASSET_NOT_PUBLISHED,
            );
        }

        this.etag.set(
            manifestEtag({ model: model.code, version: live.version }),
        );
        return {
            model: model.code,
            version: live.version,
            tiers: {
                desktop: this.required(live.files, AssetTier.desktop),
                mobile: this.required(live.files, AssetTier.mobile),
                poster: this.find(live.files, AssetTier.poster),
            },
            environment: live.environmentUrl,
            variants: live.variants,
        };
    }

    private required(files: LiveFile[], tier: AssetTier): AssetTierFileDto {
        const file = this.find(files, tier);
        // E-34 refuses a version without both GLB tiers, so this is corrupt data.
        if (!file) throw new Error(`${LIVE_ASSET_INCOMPLETE}: ${tier}`);
        return file;
    }

    private find(
        files: LiveFile[],
        tier: AssetTier,
    ): AssetTierFileDto | undefined {
        const file = files.find((f) => f.tier === tier);
        return (
            file && {
                url: file.url,
                bytes: file.bytes,
                contentType: file.contentType,
            }
        );
    }
}
