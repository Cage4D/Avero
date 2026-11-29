import { createHmac } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import {
    issueSignedToken,
    presignUrl,
    type IssuedSignedToken,
} from '@vercel/blob';
import { StorageError } from '../errors/storage.error.js';
import { BlobClient, type UploadGrant } from './blob.client.js';

// Only the network call is replaced; presignUrl is the real 2.9.0 code.
jest.mock('@vercel/blob', () => ({
    ...jest.requireActual<object>('@vercel/blob'),
    issueSignedToken: jest.fn(),
}));
const issue = jest.mocked(issueSignedToken);

const RW_TOKEN = 'vercel_blob_rw_store123_secret';
const SIGNING_KEY = 'client-signing-secret';
const VALID_UNTIL = Date.UTC(2026, 10, 29, 12, 15);

const GRANT: UploadGrant = {
    pathname: 'gt/2027.01.3/gt-desktop.glb',
    allowedContentTypes: ['model/gltf-binary'],
    maximumSizeInBytes: 52_428_800,
    validUntil: VALID_UNTIL,
    cacheControlMaxAge: 31_536_000,
};

const base64url = (value: string) => Buffer.from(value).toString('base64url');

/** A delegation shaped like the Blob API's (payload before the first dot). */
const delegation = (pathname: string): IssuedSignedToken => ({
    delegationToken: `${base64url(
        JSON.stringify({
            storeId: 'store123',
            ownerId: 'owner',
            pathname,
            operations: ['put'],
            validUntil: VALID_UNTIL,
            iat: VALID_UNTIL - 900_000,
        }),
    )}.server-signature`,
    clientSigningToken: SIGNING_KEY,
    validUntil: VALID_UNTIL,
});

/** Carried on the URL but not signed. */
const UNSIGNED = new Set(['vercel-blob-delegation', 'vercel-blob-signature']);

/** The SDK's canonical string: operation, pathname, then each limit param, byte-sorted. */
const expectedSignature = (pathname: string, params: URLSearchParams) => {
    const lines = [
        'operation=put',
        `pathname=${pathname}`,
        ...[...params]
            .filter(
                ([key]) => key.startsWith('vercel-blob-') && !UNSIGNED.has(key),
            )
            .map(([key, value]) => `${key}=${value}`),
    ].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
    return createHmac('sha256', SIGNING_KEY)
        .update(lines.join('\n'))
        .digest('base64url');
};

const client = (token?: string) =>
    new BlobClient({
        get: (key: string) =>
            key === 'BLOB_READ_WRITE_TOKEN' ? token : undefined,
    } as unknown as ConfigService);

describe('BlobClient.presignUpload (E-33 spike, I-03)', () => {
    beforeEach(() => issue.mockReset());

    it('asks the Blob API for a delegation scoped to one path, put only, the types, the cap and the expiry', async () => {
        issue.mockResolvedValue(delegation(GRANT.pathname));
        await client(RW_TOKEN).presignUpload(GRANT);
        expect(issue).toHaveBeenCalledWith({
            token: RW_TOKEN,
            pathname: GRANT.pathname,
            operations: ['put'],
            allowedContentTypes: GRANT.allowedContentTypes,
            maximumSizeInBytes: GRANT.maximumSizeInBytes,
            validUntil: VALID_UNTIL,
            abortSignal: expect.any(AbortSignal) as AbortSignal,
        });
    });

    it('returns a PUT URL carrying the exact path and limits, no overwrite, no suffix', async () => {
        issue.mockResolvedValue(delegation(GRANT.pathname));
        const { uploadUrl, expiresAt } =
            await client(RW_TOKEN).presignUpload(GRANT);

        const params = new URL(uploadUrl).searchParams;
        expect(params.get('pathname')).toBe(GRANT.pathname);
        expect(params.get('vercel-blob-allowed-content-types')).toBe(
            'model/gltf-binary',
        );
        expect(params.get('vercel-blob-maximum-size-in-bytes')).toBe(
            '52428800',
        );
        expect(params.get('vercel-blob-allow-overwrite')).toBe('false');
        expect(params.get('vercel-blob-add-random-suffix')).toBe('false');
        expect(params.get('vercel-blob-cache-control-max-age')).toBe(
            '31536000',
        );
        expect(expiresAt).toEqual(new Date(VALID_UNTIL));
    });

    it('signs the path and every limit, so editing any of them breaks the signature', async () => {
        issue.mockResolvedValue(delegation(GRANT.pathname));
        const { uploadUrl } = await client(RW_TOKEN).presignUpload(GRANT);
        const params = new URL(uploadUrl).searchParams;
        const signature = params.get('vercel-blob-signature');

        expect(signature).toBe(expectedSignature(GRANT.pathname, params));
        expect(signature).not.toBe(
            expectedSignature('gt/2027.01.3/other.glb', params),
        );
        const widened = new URLSearchParams(params);
        widened.set('vercel-blob-maximum-size-in-bytes', '999999999');
        widened.set('vercel-blob-allow-overwrite', 'true');
        expect(signature).not.toBe(expectedSignature(GRANT.pathname, widened));
    });

    it('cannot presign a path outside the delegation scope', async () => {
        await expect(
            presignUrl(delegation(GRANT.pathname), {
                operation: 'put',
                access: 'public',
                pathname: 'gt/2027.01.3/elsewhere.glb',
            }),
        ).rejects.toThrow();
    });

    it('wraps a Blob API failure as StorageError', async () => {
        issue.mockRejectedValue(new Error('503 from Blob'));
        await expect(
            client(RW_TOKEN).presignUpload(GRANT),
        ).rejects.toBeInstanceOf(StorageError);
    });

    it('is not configured without a token and refuses before any call', async () => {
        const unset = client(undefined);
        expect(unset.configured).toBe(false);
        await expect(unset.presignUpload(GRANT)).rejects.toBeInstanceOf(
            StorageError,
        );
        expect(issue).not.toHaveBeenCalled();
    });
});
