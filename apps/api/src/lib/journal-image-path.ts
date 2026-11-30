import {
    IMAGE_EXTENSIONS,
    JOURNAL_IMAGE_NAME,
    JOURNAL_IMAGE_PREFIX,
    type ImageFormat,
} from '../common/enums/media.js';

/** I-04: `journal/<yyyy>/<mm>/<random>/original.<ext>`, UTC month. */
export const journalImagePath = (
    now: Date,
    random: string,
    format: ImageFormat,
): string => {
    const yyyy = String(now.getUTCFullYear());
    const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
    const name = `${JOURNAL_IMAGE_NAME}.${IMAGE_EXTENSIONS[format]}`;
    return [JOURNAL_IMAGE_PREFIX, yyyy, mm, random, name].join('/');
};
