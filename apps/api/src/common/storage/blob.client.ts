import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { issueSignedToken, presignUrl } from '@vercel/blob';
import { StorageError } from '../errors/storage.error.js';
import {
    ASSET_BLOB_ACCESS,
    BLOB_REQUEST_TIMEOUT_MS,
    STORAGE_NOT_CONFIGURED,
} from '../enums/storage.js';

/** What one browser upload may do (I-03). */
export interface UploadGrant {
    pathname: string;
    allowedContentTypes: string[];
    maximumSizeInBytes: number;
    /** Epoch milliseconds. */
    validUntil: number;
    cacheControlMaxAge: number;
}

export interface PresignedUpload {
    uploadUrl: string;
    expiresAt: Date;
}

/**
 * The only file that talks to Vercel Blob, so tests never reach the network.
 *
 * Uploads use Vercel signed URLs: a delegation scoped to one pathname, the
 * `put` operation, the content types and the size cap, issued by the Blob
 * API, then an HMAC-signed PUT URL whose scope the CDN enforces. Overwrites
 * and random suffixes are off: version paths are unique and immutable.
 */
@Injectable()
export class BlobClient {
    private readonly token?: string;

    constructor(config: ConfigService) {
        this.token = config.get<string>('BLOB_READ_WRITE_TOKEN');
    }

    /** False locally when no store is configured. */
    get configured(): boolean {
        return this.token !== undefined;
    }

    async presignUpload(grant: UploadGrant): Promise<PresignedUpload> {
        if (!this.token) throw new StorageError(STORAGE_NOT_CONFIGURED);
        const { pathname, allowedContentTypes, maximumSizeInBytes } = grant;
        try {
            const delegation = await issueSignedToken({
                token: this.token,
                pathname,
                operations: ['put'],
                allowedContentTypes,
                maximumSizeInBytes,
                validUntil: grant.validUntil,
                abortSignal: AbortSignal.timeout(BLOB_REQUEST_TIMEOUT_MS),
            });
            const { presignedUrl } = await presignUrl(delegation, {
                operation: 'put',
                access: ASSET_BLOB_ACCESS,
                pathname,
                allowedContentTypes,
                maximumSizeInBytes,
                allowOverwrite: false,
                addRandomSuffix: false,
                cacheControlMaxAge: grant.cacheControlMaxAge,
            });
            return {
                uploadUrl: presignedUrl,
                expiresAt: new Date(delegation.validUntil),
            };
        } catch (error) {
            throw new StorageError('Failed to presign the upload', {
                cause: error,
            });
        }
    }
}
