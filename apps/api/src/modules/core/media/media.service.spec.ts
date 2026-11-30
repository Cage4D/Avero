import { Logger } from '@nestjs/common';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { ImagePurpose } from '../../../common/enums/media.js';
import { StorageError } from '../../../common/errors/storage.error.js';
import type { ImageSanitizer } from './image-sanitizer.js';
import { MediaService, type UploadedImage } from './media.service.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const CLEAN = { bytes: Buffer.from('clean'), width: 2400, height: 1350 };
const URL_BASE = 'https://store123.public.blob.vercel-storage.com/';

const setup = () => {
    const sanitizer = { sanitize: jest.fn().mockResolvedValue(CLEAN) };
    const blob = {
        put: jest.fn(({ pathname }: { pathname: string }) =>
            Promise.resolve(`${URL_BASE}${pathname}`),
        ),
    };
    const service = new MediaService(
        sanitizer as unknown as ImageSanitizer,
        blob,
    );
    return { service, sanitizer, blob };
};

const file = (buffer: Buffer): UploadedImage => ({
    buffer,
    size: buffer.length,
});
const failure = (promise: Promise<unknown>) =>
    promise.then(
        () => undefined,
        (e: unknown) => e,
    );

describe('MediaService (E-26, S-13)', () => {
    beforeEach(() => {
        jest.useFakeTimers({ now: new Date('2027-03-14T10:00:00Z') });
        jest.spyOn(Logger.prototype, 'log').mockImplementation();
        jest.spyOn(Logger.prototype, 'error').mockImplementation();
    });
    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    it('stores the cleaned bytes, never the original, at an immutable journal path', async () => {
        const { service, sanitizer, blob } = setup();
        const res = await service.uploadImage(file(PNG), ImagePurpose.COVER);

        expect(sanitizer.sanitize).toHaveBeenCalledWith(PNG, 'png');
        expect(blob.put).toHaveBeenCalledWith({
            pathname: expect.stringMatching(
                /^journal\/2027\/03\/[0-9a-f]{32}\/original\.png$/,
            ) as unknown,
            body: CLEAN.bytes,
            contentType: 'image/png',
            cacheControlMaxAge: 31_536_000,
        });
        expect(res).toEqual({
            url: expect.stringMatching(/\/original\.png$/) as unknown,
            width: 2400,
            height: 1350,
        });
    });

    it('two uploads of the same file get different paths', async () => {
        const { service, blob } = setup();
        await service.uploadImage(file(PNG), ImagePurpose.INLINE);
        await service.uploadImage(file(PNG), ImagePurpose.INLINE);
        const [a, b] = blob.put.mock.calls.map(([f]) => f.pathname);
        expect(a).not.toBe(b);
    });

    it('no file is VALIDATION_FAILED on `file`', async () => {
        const { service } = setup();
        await expect(
            failure(service.uploadImage(undefined, ImagePurpose.OG)),
        ).resolves.toMatchObject({
            code: ErrorCode.VALIDATION_FAILED,
            details: { fields: [{ path: 'file' }] },
        });
    });

    it('Q-IV-10: bytes that are not an image are UNSUPPORTED_MEDIA, never decoded', async () => {
        const { service, sanitizer, blob } = setup();
        await expect(
            failure(
                service.uploadImage(
                    file(Buffer.from('not an image')),
                    ImagePurpose.OG,
                ),
            ),
        ).resolves.toMatchObject({ code: ErrorCode.UNSUPPORTED_MEDIA });
        expect(sanitizer.sanitize).not.toHaveBeenCalled();
        expect(blob.put).not.toHaveBeenCalled();
    });

    it('an image that does not decode is UNSUPPORTED_MEDIA and is not stored', async () => {
        const { service, sanitizer, blob } = setup();
        sanitizer.sanitize.mockResolvedValue(undefined);
        await expect(
            failure(service.uploadImage(file(PNG), ImagePurpose.OG)),
        ).resolves.toMatchObject({ code: ErrorCode.UNSUPPORTED_MEDIA });
        expect(blob.put).not.toHaveBeenCalled();
    });

    it('storage down is SERVICE_UNAVAILABLE', async () => {
        const { service, blob } = setup();
        blob.put.mockRejectedValue(new StorageError('down'));
        await expect(
            failure(service.uploadImage(file(PNG), ImagePurpose.COVER)),
        ).resolves.toMatchObject({ code: ErrorCode.SERVICE_UNAVAILABLE });
    });
});
