import { Injectable, Logger } from '@nestjs/common';
import sharp, { type Metadata, type Sharp } from 'sharp';
import {
    IMAGE_MAX_PIXELS,
    IMAGE_QUALITY,
    type ImageFormat,
} from '../../../common/enums/media.js';

/** The re-encoded image: pixels only, no metadata. */
export interface CleanImage {
    bytes: Buffer;
    width: number;
    height: number;
}

/** sharp must decode the bytes as the format their signature claimed. */
const DECODES_AS: Readonly<Record<ImageFormat, (m: Metadata) => boolean>> = {
    jpeg: (m) => m.format === 'jpeg',
    png: (m) => m.format === 'png',
    webp: (m) => m.format === 'webp',
    avif: (m) => m.format === 'heif' && m.compression === 'av1',
};

const encode = (image: Sharp, format: ImageFormat): Sharp => {
    switch (format) {
        case 'jpeg':
            return image.jpeg({ quality: IMAGE_QUALITY, mozjpeg: true });
        case 'png':
            return image.png();
        case 'webp':
            return image.webp({ quality: IMAGE_QUALITY });
        case 'avif':
            return image.avif({ quality: IMAGE_QUALITY });
    }
};

/**
 * S-13 / Q-PV-07: the only file that talks to sharp. Decodes with a pixel cap,
 * applies the EXIF orientation to the pixels, and re-encodes in the same
 * format. sharp's default output drops all metadata (EXIF incl. GPS, XMP,
 * IPTC, ICC → sRGB), which is the point. Never throws on bad input.
 */
@Injectable()
export class ImageSanitizer {
    private readonly logger = new Logger(ImageSanitizer.name);

    /** Undefined when the bytes do not decode as `format`. */
    async sanitize(
        input: Buffer,
        format: ImageFormat,
    ): Promise<CleanImage | undefined> {
        try {
            const image = sharp(input, {
                limitInputPixels: IMAGE_MAX_PIXELS,
                failOn: 'error',
            });
            if (!DECODES_AS[format](await image.metadata())) return undefined;
            const { data, info } = await encode(
                image.autoOrient(),
                format,
            ).toBuffer({ resolveWithObject: true });
            return { bytes: data, width: info.width, height: info.height };
        } catch (error) {
            this.logger.warn(
                `Image refused (${format}): ${error instanceof Error ? error.message : 'unknown error'}`,
            );
            return undefined;
        }
    }
}
