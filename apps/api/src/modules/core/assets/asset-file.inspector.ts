import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { AppException } from '../../../common/errors/app.exception.js';
import { BlobClient } from '../../../common/storage/blob.client.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import {
    ASSET_FILE_MISSING_MESSAGE,
    ASSET_INVALID_MESSAGE,
    CHECKSUM_PREFIX,
} from '../../../common/enums/assets.js';
import {
    GlbInvalidError,
    glbPrefixLength,
    inspectGlbPrefix,
} from '../../../lib/glb.js';

/** A registered file as D-12 stores it. */
export interface CheckedFile {
    url: string;
    bytes: number;
    checksum: string;
    contentType: string;
}

export interface CheckedGlb extends CheckedFile {
    variants: string[];
}

interface Digest {
    checksum: string;
    bytes: number;
    prefix: Uint8Array;
}

const missing = (tier: string) =>
    new AppException(ErrorCode.ASSET_FILE_MISSING, ASSET_FILE_MISSING_MESSAGE, {
        tier,
    });

/**
 * S-16 step 3 and S-17 for E-34: each file must exist in storage at its
 * declared size; each is streamed once to hash it (SHA-256), keeping only a
 * GLB's header and JSON chunk in memory. Storage failures surface as
 * StorageError for the caller to map to SERVICE_UNAVAILABLE.
 */
@Injectable()
export class AssetFileInspector {
    constructor(private readonly blob: BlobClient) {}

    /** ASSET_FILE_MISSING unless storage holds the file at `bytes`. */
    async assertStored(
        tier: string,
        url: string,
        bytes: number,
        signal: AbortSignal,
    ): Promise<string> {
        const stored = await this.blob.head(url, signal);
        if (stored?.size !== bytes) throw missing(tier);
        return stored.contentType;
    }

    /** The environment HDR only has to exist; the request carries no size for it. */
    async assertEnvironment(url: string, signal: AbortSignal): Promise<void> {
        if (!(await this.blob.head(url, signal))) throw missing('environment');
    }

    async glb(
        tier: string,
        url: string,
        bytes: number,
        signal: AbortSignal,
    ): Promise<CheckedGlb> {
        const contentType = await this.assertStored(tier, url, bytes, signal);
        const digest = await this.digest(tier, url, bytes, signal, true);
        try {
            const { variants } = inspectGlbPrefix(digest.prefix, digest.bytes);
            return {
                url,
                bytes,
                checksum: digest.checksum,
                contentType,
                variants,
            };
        } catch (error) {
            if (!(error instanceof GlbInvalidError)) throw error;
            throw new AppException(
                ErrorCode.ASSET_INVALID,
                ASSET_INVALID_MESSAGE,
                {
                    tier,
                    reason: error.reason,
                },
            );
        }
    }

    async file(
        tier: string,
        url: string,
        bytes: number,
        signal: AbortSignal,
    ): Promise<CheckedFile> {
        const contentType = await this.assertStored(tier, url, bytes, signal);
        const { checksum } = await this.digest(tier, url, bytes, signal, false);
        return { url, bytes, checksum, contentType };
    }

    private async digest(
        tier: string,
        url: string,
        bytes: number,
        signal: AbortSignal,
        keepGlbPrefix: boolean,
    ): Promise<Digest> {
        const hash = createHash('sha256');
        const kept: Uint8Array[] = [];
        let total = 0;
        let keptBytes = 0;
        let need = keepGlbPrefix ? undefined : 0;
        for await (const chunk of this.blob.read(url, signal)) {
            hash.update(chunk);
            total += chunk.byteLength;
            if (need === undefined || keptBytes < need) {
                kept.push(chunk);
                keptBytes += chunk.byteLength;
                need ??= glbPrefixLength(Buffer.concat(kept));
            }
        }
        // The file changed between HEAD and GET, or the stream was cut short.
        if (total !== bytes) throw missing(tier);
        const all = Buffer.concat(kept);
        return {
            checksum: `${CHECKSUM_PREFIX}${hash.digest('hex')}`,
            bytes: total,
            prefix: all.subarray(0, need ?? all.byteLength),
        };
    }
}
