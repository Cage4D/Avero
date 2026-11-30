import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { put } from '@vercel/blob';
import { StorageError } from '../errors/storage.error.js';
import {
    ASSET_BLOB_ACCESS,
    BLOB_REQUEST_TIMEOUT_MS,
    STORAGE_NOT_CONFIGURED,
} from '../enums/storage.js';

/** One server-side upload (I-04): public, immutable, at a fixed pathname. */
export interface FileToStore {
    pathname: string;
    body: Buffer;
    contentType: string;
    cacheControlMaxAge: number;
}

/**
 * I-04: bytes that pass through the API (E-26 images) go to Vercel Blob here.
 * Browser uploads (I-03) and reads stay in `BlobClient`. One attempt, 10 s;
 * no overwrite and no random suffix, so a path is written once.
 */
@Injectable()
export class BlobWriter {
    private readonly token?: string;

    constructor(config: ConfigService) {
        this.token = config.get<string>('BLOB_READ_WRITE_TOKEN');
    }

    /** The stored file's public URL; StorageError when storage refuses or is unset. */
    async put(file: FileToStore): Promise<string> {
        if (!this.token) throw new StorageError(STORAGE_NOT_CONFIGURED);
        try {
            const { url } = await put(file.pathname, file.body, {
                token: this.token,
                access: ASSET_BLOB_ACCESS,
                contentType: file.contentType,
                cacheControlMaxAge: file.cacheControlMaxAge,
                addRandomSuffix: false,
                allowOverwrite: false,
                abortSignal: AbortSignal.timeout(BLOB_REQUEST_TIMEOUT_MS),
            });
            return url;
        } catch (error) {
            throw new StorageError('Failed to store the file', {
                cause: error,
            });
        }
    }
}
