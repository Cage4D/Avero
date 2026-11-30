import { Injectable, Logger } from '@nestjs/common';
import { AssetTier } from '../../../../generated/prisma/enums.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { SERVICE_UNAVAILABLE_MESSAGE } from '../../../common/errors/error-map.js';
import { StorageError } from '../../../common/errors/storage.error.js';
import { AssetRepo } from '../../../common/repos/asset.repo.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { ASSET_REGISTER_TIMEOUT_MS } from '../../../common/enums/assets.js';
import { assetVerdict, type AssetVerdict } from '../../../lib/asset-verdict.js';
import {
    AssetFileInspector,
    type CheckedFile,
} from './asset-file.inspector.js';
import type { RegisterAssetVersionDto } from './dto/index.js';

/** A D-12 row to insert. */
export type VerifiedFile = CheckedFile & { tier: AssetTier };

export interface Verification extends AssetVerdict {
    files: VerifiedFile[];
}

const row = (tier: AssetTier, f: CheckedFile): VerifiedFile => ({
    tier,
    url: f.url,
    bytes: f.bytes,
    checksum: f.checksum,
    contentType: f.contentType,
});

/**
 * S-16 steps 3–7 for E-34: storage checks, hashes, variants and the verdict,
 * all within one time budget. Storage failures and the budget running out
 * answer SERVICE_UNAVAILABLE; E-34 is idempotent, so the admin retries.
 */
@Injectable()
export class AssetVerificationService {
    private readonly logger = new Logger(AssetVerificationService.name);

    constructor(
        private readonly assetRepo: AssetRepo,
        private readonly inspector: AssetFileInspector,
    ) {}

    async verify({
        modelCode,
        files,
        environmentUrl,
    }: RegisterAssetVersionDto): Promise<Verification> {
        const signal = AbortSignal.timeout(ASSET_REGISTER_TIMEOUT_MS);
        const { desktop, mobile, poster } = files;
        try {
            const [d, m, p, expected] = await Promise.all([
                this.inspector.glb(
                    'desktop',
                    desktop.url,
                    desktop.bytes,
                    signal,
                ),
                this.inspector.glb('mobile', mobile.url, mobile.bytes, signal),
                poster &&
                    this.inspector.file(
                        'poster',
                        poster.url,
                        poster.bytes,
                        signal,
                    ),
                this.expectedCodes(modelCode),
                this.inspector.assertEnvironment(environmentUrl, signal),
            ]);
            const verdict = assetVerdict({
                expected,
                variants: { desktop: d.variants, mobile: m.variants },
                bytes: { desktop: d.bytes, mobile: m.bytes },
            });
            return {
                ...verdict,
                files: [
                    row(AssetTier.desktop, d),
                    row(AssetTier.mobile, m),
                    ...(p ? [row(AssetTier.poster, p)] : []),
                ],
            };
        } catch (error) {
            if (!(error instanceof StorageError)) throw error;
            this.logger.error(
                `E-34 storage failure: ${error.message} (${String(error.cause)})`,
            );
            throw new AppException(
                ErrorCode.SERVICE_UNAVAILABLE,
                SERVICE_UNAVAILABLE_MESSAGE,
            );
        }
    }

    /** S-16 step 5: codes in 3D-rendered categories sold on any trim of the model. */
    private async expectedCodes(modelCode: string): Promise<string[]> {
        const options = await this.assetRepo.findOptions({
            where: {
                category: { rendersIn3d: true },
                trims: { some: { trim: { model: { code: modelCode } } } },
            },
            select: { code: true },
        });
        return options.map((option) => option.code);
    }
}
