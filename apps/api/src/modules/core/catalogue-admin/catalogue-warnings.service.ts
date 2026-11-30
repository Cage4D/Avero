import { Injectable } from '@nestjs/common';
import { CatalogueWarningCode } from '../../../common/enums/catalogue-admin.js';
import { AssetRepo } from '../../../common/repos/asset.repo.js';
import { CatalogueAdminRepo } from '../../../common/repos/catalogue-admin.repo.js';
import type { CatalogueWarningDto } from './dto/index.js';

/**
 * F-15 catalogue coupling (S-05 step 6): after a write that changes what a
 * model offers, every offered option code in a `rendersIn3d` category (the
 * codes E-34 expects) missing from the model's live asset variants is a
 * warning. No live asset, no warning. Never blocks the write.
 */
@Injectable()
export class CatalogueWarningsService {
    constructor(
        private readonly catalogue: CatalogueAdminRepo,
        private readonly assets: AssetRepo,
    ) {}

    async forModels(
        modelIds: readonly string[],
    ): Promise<CatalogueWarningDto[]> {
        if (modelIds.length === 0) return [];
        const ids = [...new Set(modelIds)];
        const [live, offered] = await Promise.all([
            this.assets.findMany({
                where: { modelId: { in: ids }, isLive: true },
                select: {
                    modelId: true,
                    version: true,
                    variants: true,
                    model: { select: { code: true } },
                },
            }),
            this.catalogue.rules.findManyTrimOptions({
                where: {
                    trim: { modelId: { in: ids } },
                    option: { category: { rendersIn3d: true } },
                },
                select: {
                    option: { select: { code: true } },
                    trim: { select: { modelId: true } },
                },
            }),
        ]);

        return live.flatMap((asset) => {
            const variants = new Set(asset.variants);
            const missing = new Set(
                offered
                    .filter((o) => o.trim.modelId === asset.modelId)
                    .map((o) => o.option.code)
                    .filter((code) => !variants.has(code)),
            );
            return [...missing].sort().map((optionCode) => ({
                code: CatalogueWarningCode.OPTION_NOT_IN_LIVE_ASSET,
                optionCode,
                modelCode: asset.model.code,
                assetVersion: asset.version,
            }));
        });
    }
}
