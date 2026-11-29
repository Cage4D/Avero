import { Inject, Injectable, Logger } from '@nestjs/common';
import { ModelStatus } from '../../../../generated/prisma/enums.js';
import { CLOCK, type Clock } from '../../../common/clock/clock.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { SERVICE_UNAVAILABLE_MESSAGE } from '../../../common/errors/error-map.js';
import { StorageError } from '../../../common/errors/storage.error.js';
import { validationFailed } from '../../../common/errors/validation.js';
import { AssetRepo } from '../../../common/repos/asset.repo.js';
import { BlobClient } from '../../../common/storage/blob.client.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import {
    MODEL_NOT_CONFIGURABLE,
    MODEL_NOT_FOUND,
} from '../../../common/enums/catalogue.js';
import {
    UPLOAD_CACHE_MAX_AGE_SECONDS,
    UPLOAD_FILE_NAME_RULE,
    UPLOAD_MAX_BYTES,
    UPLOAD_TOKEN_TTL_MS,
    UploadHttpMethod,
    VERSION_TAKEN,
} from '../../../common/enums/assets.js';
import { STORAGE_NOT_CONFIGURED } from '../../../common/enums/storage.js';
import { uploadFileNames, uploadScope } from '../../../lib/upload-path.js';
import type { CreateUploadTokenDto, UploadTokenDto } from './dto/index.js';

/** S-16 upload token (E-33): one file of an unused version of a live model. */
@Injectable()
export class AssetUploadService {
    private readonly logger = new Logger(AssetUploadService.name);

    constructor(
        private readonly assetRepo: AssetRepo,
        private readonly blob: BlobClient,
        @Inject(CLOCK) private readonly clock: Clock,
    ) {}

    async createToken(request: CreateUploadTokenDto): Promise<UploadTokenDto> {
        const scope = uploadScope(request);
        if (!scope) {
            const allowed = uploadFileNames(request.modelCode, request.tier);
            throw validationFailed([
                {
                    path: 'fileName',
                    rule: UPLOAD_FILE_NAME_RULE,
                    message: `fileName must be ${allowed.join(' or ')}`,
                },
            ]);
        }
        if (!this.blob.configured) {
            this.logger.warn(`E-33 refused: ${STORAGE_NOT_CONFIGURED}`);
            throw this.unavailable();
        }
        await this.assertVersionFree(request.modelCode, request.version);

        try {
            const { uploadUrl, expiresAt } = await this.blob.presignUpload({
                ...scope,
                maximumSizeInBytes: UPLOAD_MAX_BYTES,
                validUntil: this.clock.now().getTime() + UPLOAD_TOKEN_TTL_MS,
                cacheControlMaxAge: UPLOAD_CACHE_MAX_AGE_SECONDS,
            });
            return {
                ...scope,
                uploadUrl,
                method: UploadHttpMethod.PUT,
                expiresAt,
                maxBytes: UPLOAD_MAX_BYTES,
            };
        } catch (error) {
            if (!(error instanceof StorageError)) throw error;
            this.logger.error(`E-33 presign failed: ${String(error.cause)}`);
            throw this.unavailable();
        }
    }

    /** The model exists and is live, and no version of it has this label. */
    private async assertVersionFree(code: string, version: string) {
        const model = await this.assetRepo.findModel({
            where: { code },
            select: {
                status: true,
                assets: { where: { version }, select: { id: true } },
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
        if (model.assets.length > 0) {
            throw new AppException(ErrorCode.VERSION_TAKEN, VERSION_TAKEN);
        }
    }

    private unavailable() {
        return new AppException(
            ErrorCode.SERVICE_UNAVAILABLE,
            SERVICE_UNAVAILABLE_MESSAGE,
        );
    }
}
