import { createHash } from 'node:crypto';
import { AppException } from '../../../common/errors/app.exception.js';
import type { BlobClient } from '../../../common/storage/blob.client.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { glbWithVariants } from '../../../../test/fixtures/glb.js';
import { AssetFileInspector } from './asset-file.inspector.js';

const URL_ = 'https://h/gt/2027.01.3/gt-desktop.glb';
const signal = new AbortController().signal;

/** Yields `bytes` in `size`-byte chunks, like a network stream. */
async function* chunked(bytes: Uint8Array, size: number) {
    for (let i = 0; i < bytes.byteLength; i += size) {
        yield bytes.subarray(i, i + size);
        await Promise.resolve();
    }
}

const setup = (
    bytes: Uint8Array,
    {
        size = bytes.byteLength,
        chunk = 7,
        stored = true,
    }: { size?: number; chunk?: number; stored?: boolean } = {},
) => {
    const blob = {
        head: jest
            .fn()
            .mockResolvedValue(
                stored ? { size, contentType: 'model/gltf-binary' } : undefined,
            ),
        read: jest.fn(() => chunked(bytes, chunk)),
    };
    return {
        inspector: new AssetFileInspector(blob as unknown as BlobClient),
        blob,
    };
};

const sha256 = (bytes: Uint8Array) =>
    `sha256:${createHash('sha256').update(bytes).digest('hex')}`;

const codeOf = async (promise: Promise<unknown>) => {
    const error = await promise.catch((e: unknown) => e);
    return error instanceof AppException ? error.code : error;
};

describe('AssetFileInspector (S-16 step 3, S-17)', () => {
    it('streams a GLB in small chunks: whole-file SHA-256, variants from the JSON chunk', async () => {
        const file = glbWithVariants(['paint-black', 'wheel-20'], 64 * 1024);
        const { inspector } = setup(file, { chunk: 1000 });
        await expect(
            inspector.glb('desktop', URL_, file.byteLength, signal),
        ).resolves.toEqual({
            url: URL_,
            bytes: file.byteLength,
            checksum: sha256(file),
            contentType: 'model/gltf-binary',
            variants: ['paint-black', 'wheel-20'],
        });
    });

    it('works when the first chunk is smaller than the GLB headers', async () => {
        const file = glbWithVariants(['paint-black']);
        const { inspector } = setup(file, { chunk: 3 });
        await expect(
            inspector.glb('desktop', URL_, file.byteLength, signal),
        ).resolves.toMatchObject({ variants: ['paint-black'] });
    });

    it('is ASSET_FILE_MISSING when storage has no such file', async () => {
        const file = glbWithVariants([]);
        const { inspector, blob } = setup(file, { stored: false });
        expect(
            await codeOf(
                inspector.glb('desktop', URL_, file.byteLength, signal),
            ),
        ).toBe(ErrorCode.ASSET_FILE_MISSING);
        expect(blob.read).not.toHaveBeenCalled();
    });

    it('is ASSET_FILE_MISSING when the stored size differs from the declared one', async () => {
        const file = glbWithVariants([]);
        const { inspector } = setup(file, { size: file.byteLength + 1 });
        expect(
            await codeOf(
                inspector.glb('desktop', URL_, file.byteLength, signal),
            ),
        ).toBe(ErrorCode.ASSET_FILE_MISSING);
    });

    it('is ASSET_FILE_MISSING when the stream ends short of the stored size', async () => {
        const file = glbWithVariants([], 1024);
        const { inspector, blob } = setup(file);
        blob.read.mockImplementation(() =>
            chunked(file.subarray(0, file.byteLength - 8), 100),
        );
        expect(
            await codeOf(
                inspector.glb('desktop', URL_, file.byteLength, signal),
            ),
        ).toBe(ErrorCode.ASSET_FILE_MISSING);
    });

    it('is ASSET_INVALID, naming the tier, for bytes that are not a GLB', async () => {
        const junk = new TextEncoder().encode(
            'not a glb at all, just text....',
        );
        const { inspector } = setup(junk);
        const error = await inspector
            .glb('mobile', URL_, junk.byteLength, signal)
            .catch((e: unknown) => e);
        expect(error).toMatchObject({
            code: ErrorCode.ASSET_INVALID,
            details: { tier: 'mobile', reason: 'bad magic' },
        });
    });

    it('hashes a poster without inspecting it', async () => {
        const poster = new Uint8Array(5000).fill(9);
        const { inspector } = setup(poster, { chunk: 512 });
        await expect(
            inspector.file('poster', URL_, poster.byteLength, signal),
        ).resolves.toMatchObject({
            bytes: 5000,
            checksum: sha256(poster),
        });
    });

    it('only needs the environment file to exist', async () => {
        const { inspector } = setup(new Uint8Array(1), { stored: false });
        expect(await codeOf(inspector.assertEnvironment(URL_, signal))).toBe(
            ErrorCode.ASSET_FILE_MISSING,
        );
    });
});
