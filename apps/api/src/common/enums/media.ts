/**
 * E-26 journal images (S-13, I-04, OD-02 = frontend resizing, so no width
 * variants). Library: sharp, owner-approved 2026-11-30.
 */
export const ADMIN_MEDIA_ROUTE = 'admin/media';
export const MEDIA_IMAGES_PATH = 'images';
export const IMAGE_FILE_FIELD = 'file';

/** Phase 4 E-26: ≤ 4 MB, checked by multer while the stream is read. */
export const IMAGE_MAX_BYTES = 4 * 1024 * 1024;
/** Decode-bomb guard: a 4 MB file may not claim more pixels than this (≈ 8K × 5K). */
export const IMAGE_MAX_PIXELS = 40_000_000;
/** One file plus `purpose`; anything else is refused by multer. */
export const IMAGE_MAX_FIELDS = 2;

export enum ImagePurpose {
    COVER = 'cover',
    INLINE = 'inline',
    OG = 'og',
}

export const IMAGE_FORMATS = ['jpeg', 'png', 'webp', 'avif'] as const;
export type ImageFormat = (typeof IMAGE_FORMATS)[number];

export const IMAGE_CONTENT_TYPES: Readonly<Record<ImageFormat, string>> = {
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    avif: 'image/avif',
};
export const IMAGE_EXTENSIONS: Readonly<Record<ImageFormat, string>> = {
    jpeg: 'jpg',
    png: 'png',
    webp: 'webp',
    avif: 'avif',
};

/** Owner decision 2026-11-30: lossy formats re-encode at 90; PNG stays lossless. */
export const IMAGE_QUALITY = 90;

/** I-04: `journal/<yyyy>/<mm>/<random>/original.<ext>`, immutable. */
export const JOURNAL_IMAGE_PREFIX = 'journal';
export const JOURNAL_IMAGE_NAME = 'original';
export const JOURNAL_IMAGE_RANDOM_BYTES = 16;
export const IMAGE_CACHE_MAX_AGE_SECONDS = 31_536_000;

export const UNSUPPORTED_IMAGE =
    'The file must be a JPEG, PNG, WebP or AVIF image.';
export const IMAGE_STORE_UNAVAILABLE =
    'Image storage is unavailable; try again shortly.';
