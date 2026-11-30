import { randomBytes } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { AppException } from '../../../common/errors/app.exception.js';
import { StorageError } from '../../../common/errors/storage.error.js';
import { validationFailed } from '../../../common/errors/validation.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import {
    IMAGE_CACHE_MAX_AGE_SECONDS,
    IMAGE_CONTENT_TYPES,
    IMAGE_FILE_FIELD,
    IMAGE_STORE_UNAVAILABLE,
    JOURNAL_IMAGE_RANDOM_BYTES,
    UNSUPPORTED_IMAGE,
    type ImagePurpose,
} from '../../../common/enums/media.js';
import { BlobWriter } from '../../../common/storage/blob-writer.js';
import { imageTypeOf } from '../../../lib/image-type.js';
import { journalImagePath } from '../../../lib/journal-image-path.js';
import type { ImageUploadDto } from './dto/index.js';
import { ImageSanitizer } from './image-sanitizer.js';

/** What the service reads from multer's file (no `@types/multer` is installed). */
export interface UploadedImage {
    buffer: Buffer;
    size: number;
}

/**
 * S-13 (E-26): multer has already capped the size at 4 MB → type from magic
 * bytes → decode, orient and strip metadata → store at an immutable journal
 * path (I-04) → `{ url, width, height }`. The original bytes are never stored.
 */
@Injectable()
export class MediaService {
    private readonly logger = new Logger(MediaService.name);

    constructor(
        private readonly sanitizer: ImageSanitizer,
        private readonly blob: BlobWriter,
    ) {}

    async uploadImage(
        file: UploadedImage | undefined,
        purpose: ImagePurpose,
    ): Promise<ImageUploadDto> {
        if (!file) {
            throw validationFailed([
                {
                    path: IMAGE_FILE_FIELD,
                    rule: 'required',
                    message: 'file is required',
                },
            ]);
        }
        const format = imageTypeOf(file.buffer);
        const clean =
            format && (await this.sanitizer.sanitize(file.buffer, format));
        if (!format || !clean) {
            throw new AppException(
                ErrorCode.UNSUPPORTED_MEDIA,
                UNSUPPORTED_IMAGE,
            );
        }

        const random = randomBytes(JOURNAL_IMAGE_RANDOM_BYTES).toString('hex');
        try {
            const url = await this.blob.put({
                pathname: journalImagePath(new Date(), random, format),
                body: clean.bytes,
                contentType: IMAGE_CONTENT_TYPES[format],
                cacheControlMaxAge: IMAGE_CACHE_MAX_AGE_SECONDS,
            });
            this.logger.log(
                `E-26 stored ${format} ${clean.width}x${clean.height} purpose=${purpose} bytes=${file.size}->${clean.bytes.length}`,
            );
            return { url, width: clean.width, height: clean.height };
        } catch (error) {
            if (!(error instanceof StorageError)) throw error;
            this.logger.error(`E-26 store failed: ${error.message}`);
            throw new AppException(
                ErrorCode.SERVICE_UNAVAILABLE,
                IMAGE_STORE_UNAVAILABLE,
            );
        }
    }
}
