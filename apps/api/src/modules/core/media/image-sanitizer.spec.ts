import { Logger } from '@nestjs/common';
import sharp from 'sharp';
import type { ImageFormat } from '../../../common/enums/media.js';
import {
    SECRETS,
    hasGpsBlock,
    imageWithMetadata,
    pngClaiming,
    withIptc,
} from '../../../../test/fixtures/images.js';
import { ImageSanitizer } from './image-sanitizer.js';

const FORMATS: ImageFormat[] = ['jpeg', 'png', 'webp', 'avif'];
const sanitizer = new ImageSanitizer();

describe('ImageSanitizer (S-13, Q-PV-07)', () => {
    beforeEach(() => jest.spyOn(Logger.prototype, 'warn').mockImplementation());
    afterEach(() => jest.restoreAllMocks());

    it.each(FORMATS)(
        'Q-PV-07 %s: EXIF with GPS, XMP and ICC go in; pixels come out with no metadata',
        async (format) => {
            const input = await imageWithMetadata(format);
            const before = await sharp(input).metadata();
            expect(before.exif && hasGpsBlock(before.exif)).toBe(true);
            expect(before.exif?.includes(SECRETS.exif)).toBe(true);
            expect(before.xmp?.includes(SECRETS.xmp)).toBe(true);
            expect(before.icc).toBeDefined();
            // HEIF keeps rotation in an irot box, not EXIF, so only the
            // others carry orientation 6 in; all four must carry none out.
            const exifRotated = format !== 'avif';
            if (exifRotated) expect(before.orientation).toBe(6);

            const clean = await sanitizer.sanitize(input, format);
            expect(clean).toBeDefined();
            const after = await sharp(clean!.bytes).metadata();
            expect(after.exif).toBeUndefined();
            expect(after.xmp).toBeUndefined();
            expect(after.iptc).toBeUndefined();
            expect(after.icc).toBeUndefined();
            expect(after.orientation).toBeUndefined();
            for (const secret of Object.values(SECRETS)) {
                expect(clean!.bytes.includes(secret)).toBe(false);
            }
            // Orientation 6 was applied to the pixels, so the image stands up.
            expect(clean).toMatchObject(
                exifRotated
                    ? { width: 48, height: 64 }
                    : { width: before.width, height: before.height },
            );
        },
    );

    it('Q-PV-07 jpeg: an IPTC by-line (APP13) is removed too', async () => {
        const input = withIptc(await imageWithMetadata('jpeg'));
        expect(input.includes(SECRETS.iptc)).toBe(true);
        const clean = await sanitizer.sanitize(input, 'jpeg');
        expect(clean!.bytes.includes(SECRETS.iptc)).toBe(false);
        expect((await sharp(clean!.bytes).metadata()).iptc).toBeUndefined();
    });

    it('keeps the format: PNG stays PNG, AVIF stays AVIF', async () => {
        for (const format of FORMATS) {
            const clean = await sanitizer.sanitize(
                await imageWithMetadata(format),
                format,
            );
            const { format: out, compression } = await sharp(
                clean!.bytes,
            ).metadata();
            expect(format === 'avif' ? [out, compression] : out).toEqual(
                format === 'avif' ? ['heif', 'av1'] : format,
            );
        }
    });

    it('refuses bytes that do not decode as the claimed format', async () => {
        const png = await imageWithMetadata('png');
        await expect(sanitizer.sanitize(png, 'jpeg')).resolves.toBeUndefined();
        await expect(
            sanitizer.sanitize(
                Buffer.from([0xff, 0xd8, 0xff, 0, 1, 2]),
                'jpeg',
            ),
        ).resolves.toBeUndefined();
    });

    it('refuses a decompression bomb before decoding it (pixel cap)', async () => {
        await expect(
            sanitizer.sanitize(await pngClaiming(10_000, 10_000), 'png'),
        ).resolves.toBeUndefined();
    });
});
