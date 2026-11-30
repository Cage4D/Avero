import type { ConfigService } from '@nestjs/config';
import { put, type PutBlobResult } from '@vercel/blob';
import { StorageError } from '../errors/storage.error.js';
import { BlobWriter, type FileToStore } from './blob-writer.js';

jest.mock('@vercel/blob', () => ({
    ...jest.requireActual<object>('@vercel/blob'),
    put: jest.fn(),
}));
const putBlob = jest.mocked(put);

const TOKEN = 'vercel_blob_rw_store123_secret';
const FILE: FileToStore = {
    pathname: 'journal/2027/03/abc/original.webp',
    body: Buffer.from('pixels'),
    contentType: 'image/webp',
    cacheControlMaxAge: 31_536_000,
};
const writer = (token?: string) =>
    new BlobWriter({ get: () => token } as unknown as ConfigService);

describe('BlobWriter (I-04)', () => {
    afterEach(() => jest.resetAllMocks());

    it('stores public, immutable, at the exact path, with a timeout', async () => {
        const url = `https://store123.public.blob.vercel-storage.com/${FILE.pathname}`;
        putBlob.mockResolvedValue({ url } as PutBlobResult);
        await expect(writer(TOKEN).put(FILE)).resolves.toBe(url);
        expect(putBlob).toHaveBeenCalledWith(FILE.pathname, FILE.body, {
            token: TOKEN,
            access: 'public',
            contentType: 'image/webp',
            cacheControlMaxAge: 31_536_000,
            addRandomSuffix: false,
            allowOverwrite: false,
            abortSignal: expect.any(AbortSignal) as unknown,
        });
    });

    it('a storage failure is a StorageError carrying the cause', async () => {
        const cause = new Error('blob down');
        putBlob.mockRejectedValue(cause);
        await expect(writer(TOKEN).put(FILE)).rejects.toMatchObject({
            name: 'StorageError',
            cause,
        });
    });

    it('without a token it refuses before any network call', async () => {
        await expect(writer().put(FILE)).rejects.toBeInstanceOf(StorageError);
        expect(putBlob).not.toHaveBeenCalled();
    });
});
