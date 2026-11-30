import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
    BlobNotFoundError,
    head,
    issueSignedToken,
    presignUrl,
} from '@vercel/blob';
import { StorageError } from '../errors/storage.error.js';
import {
    ASSET_BLOB_ACCESS,
    BLOB_REQUEST_TIMEOUT_MS,
    STORAGE_NOT_CONFIGURED,
} from '../enums/storage.js';
import { blobPublicHost, blobStoreIdOf } from '../../lib/asset-url.js';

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

/** What storage says about a stored file (E-34). */
export interface StoredBlob {
    size: number;
    contentType: string;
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

    /** The host serving this store's public files; E-34 accepts only it. */
    get publicHost(): string | undefined {
        const storeId = this.token && blobStoreIdOf(this.token);
        return storeId ? blobPublicHost(storeId) : undefined;
    }

    /** Size and type of a stored file, or undefined when there is none. */
    async head(
        url: string,
        signal: AbortSignal,
    ): Promise<StoredBlob | undefined> {
        if (!this.token) throw new StorageError(STORAGE_NOT_CONFIGURED);
        try {
            const { size, contentType } = await head(url, {
                token: this.token,
                abortSignal: signal,
            });
            return { size, contentType };
        } catch (error) {
            if (error instanceof BlobNotFoundError) return undefined;
            throw new StorageError('Failed to read file metadata', {
                cause: error,
            });
        }
    }

    /** Streams a public file's bytes, so a large GLB is never held whole. */
    async *read(url: string, signal: AbortSignal): AsyncGenerator<Uint8Array> {
        let res: Response;
        try {
            res = await fetch(url, { signal });
        } catch (error) {
            throw new StorageError('Failed to fetch file', { cause: error });
        }
        if (!res.ok || !res.body) {
            throw new StorageError(`Fetching file answered ${res.status}`);
        }
        try {
            for await (const chunk of res.body) yield chunk;
        } catch (error) {
            throw new StorageError('File stream failed', { cause: error });
        }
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
