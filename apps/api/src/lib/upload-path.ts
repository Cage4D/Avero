import { UPLOAD_FILE_TYPES, type UploadTier } from '../common/enums/assets.js';

export interface UploadTarget {
    modelCode: string;
    version: string;
    tier: UploadTier;
    fileName: string;
}

export interface UploadScope {
    /** `<model>/<version>/<fileName>`, the only path the grant may write (I-03). */
    pathname: string;
    allowedContentTypes: string[];
}

/** File names a tier accepts for a model: `<model>-<tier>.<ext>` (S-16). */
export const uploadFileNames = (
    modelCode: string,
    tier: UploadTier,
): string[] =>
    Object.keys(UPLOAD_FILE_TYPES[tier]).map(
        (ext) => `${modelCode}-${tier}.${ext}`,
    );

/**
 * The upload's path and content types, or undefined when the file name is
 * not one the tier accepts. The extension picks the content types, so a
 * poster `.webp` can only be uploaded as `image/webp`.
 */
export const uploadScope = ({
    modelCode,
    version,
    tier,
    fileName,
}: UploadTarget): UploadScope | undefined => {
    const match = Object.entries(UPLOAD_FILE_TYPES[tier]).find(
        ([ext]) => fileName === `${modelCode}-${tier}.${ext}`,
    );
    if (!match) return undefined;
    return {
        pathname: `${modelCode}/${version}/${fileName}`,
        allowedContentTypes: [...match[1]],
    };
};
