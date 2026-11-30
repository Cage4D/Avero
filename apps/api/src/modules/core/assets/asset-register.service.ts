import { Injectable, Logger } from '@nestjs/common';
import {
    AssetStatus,
    ModelStatus,
} from '../../../../generated/prisma/enums.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { SERVICE_UNAVAILABLE_MESSAGE } from '../../../common/errors/error-map.js';
import { RepoError } from '../../../common/errors/repo.error.js';
import { AssetRepo } from '../../../common/repos/asset.repo.js';
import { BlobClient } from '../../../common/storage/blob.client.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { UNIQUE_VIOLATION } from '../../../common/enums/prisma.js';
import {
    MODEL_NOT_CONFIGURABLE,
    MODEL_NOT_FOUND,
} from '../../../common/enums/catalogue.js';
import { VERSION_TAKEN } from '../../../common/enums/assets.js';
import { STORAGE_NOT_CONFIGURED } from '../../../common/enums/storage.js';
import { isReplay } from '../../../lib/asset-replay.js';
import { alertRejected } from './asset-alerts.js';
import { assertIssuedUrls } from './asset-urls.js';
import { AssetVerificationService } from './asset-verification.service.js';
import { toAdminAssetVersion } from './asset-version.mapper.js';
import {
    adminAssetVersionSelect,
    registeredAssetVersionSelect,
    type AdminAssetVersionDto,
    type RegisterAssetVersionDto,
    type RegisteredAssetVersionRow,
} from './dto/index.js';

export interface RegisteredVersion {
    /** False for an idempotent replay: 200 instead of 201. */
    created: boolean;
    version: AdminAssetVersionDto;
}

/**
 * S-16 register (E-34) with OD-05 = reject: URLs, model, idempotent replay,
 * verification, then one nested insert of D-11 and its D-12 files.
 */
@Injectable()
export class AssetRegisterService {
    private readonly logger = new Logger(AssetRegisterService.name);

    constructor(
        private readonly assetRepo: AssetRepo,
        private readonly blob: BlobClient,
        private readonly verification: AssetVerificationService,
    ) {}

    async register(
        input: RegisterAssetVersionDto,
        adminId: string,
    ): Promise<RegisteredVersion> {
        const host = this.blob.publicHost;
        if (!host) {
            this.logger.warn(`E-34 refused: ${STORAGE_NOT_CONFIGURED}`);
            throw new AppException(
                ErrorCode.SERVICE_UNAVAILABLE,
                SERVICE_UNAVAILABLE_MESSAGE,
            );
        }
        assertIssuedUrls(input, host);

        const model = await this.findModel(input);
        const [stored] = model.assets;
        if (stored) return this.replay(stored, input);

        const verdict = await this.verification.verify(input);
        try {
            const row = await this.assetRepo.create({
                data: {
                    model: { connect: { id: model.id } },
                    version: input.version,
                    environmentUrl: input.environmentUrl,
                    status: verdict.verified
                        ? AssetStatus.verified
                        : AssetStatus.rejected,
                    variants: verdict.variants,
                    missingCodes: verdict.missingCodes,
                    extraVariants: verdict.extraVariants,
                    warnings: verdict.warnings,
                    createdBy: { connect: { id: adminId } },
                    files: { create: verdict.files },
                },
                select: adminAssetVersionSelect,
            });
            if (!verdict.verified)
                alertRejected(this.logger, input, verdict.missingCodes);
            return { created: true, version: toAdminAssetVersion(row) };
        } catch (error) {
            if (
                !(error instanceof RepoError) ||
                !error.hasPrismaCode(UNIQUE_VIOLATION)
            ) {
                throw error;
            }
            // A concurrent E-34 registered this label first.
            const [winner] = (await this.findModel(input)).assets;
            if (!winner) throw error;
            return this.replay(winner, input);
        }
    }

    private async findModel({ modelCode, version }: RegisterAssetVersionDto) {
        const model = await this.assetRepo.findModel({
            where: { code: modelCode },
            select: {
                id: true,
                status: true,
                assets: {
                    where: { version },
                    select: registeredAssetVersionSelect,
                },
            },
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
        return model;
    }

    /** S-16 step 2: identical input → the stored version; else VERSION_TAKEN. */
    private replay(
        stored: RegisteredAssetVersionRow,
        input: RegisterAssetVersionDto,
    ): RegisteredVersion {
        const { desktop, mobile, poster } = input.files;
        const files = [
            { tier: 'desktop', ...desktop },
            { tier: 'mobile', ...mobile },
            ...(poster ? [{ tier: 'poster', ...poster }] : []),
        ];
        if (
            !isReplay(stored, { environmentUrl: input.environmentUrl, files })
        ) {
            throw new AppException(ErrorCode.VERSION_TAKEN, VERSION_TAKEN);
        }
        return { created: false, version: toAdminAssetVersion(stored) };
    }
}
