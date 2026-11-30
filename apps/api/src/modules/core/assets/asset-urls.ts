import { AppException } from '../../../common/errors/app.exception.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import {
    ASSET_URL_INVALID_MESSAGE,
    UploadTier,
} from '../../../common/enums/assets.js';
import { issuedScopeOf } from '../../../lib/asset-url.js';
import type { RegisterAssetVersionDto } from './dto/index.js';

/**
 * S-16 step 1 (Q-SE-13): every URL must be exactly the path E-33 issues for
 * its tier, on our store's public host. Names the first offending field.
 */
export const assertIssuedUrls = (
    { modelCode, version, files, environmentUrl }: RegisterAssetVersionDto,
    host: string,
): void => {
    const urls: [UploadTier, string, string | undefined][] = [
        [UploadTier.desktop, 'files.desktop.url', files.desktop.url],
        [UploadTier.mobile, 'files.mobile.url', files.mobile.url],
        [UploadTier.poster, 'files.poster.url', files.poster?.url],
        [UploadTier.environment, 'environmentUrl', environmentUrl],
    ];
    for (const [tier, field, url] of urls) {
        if (url === undefined) continue;
        if (!issuedScopeOf(url, host, { modelCode, version, tier })) {
            throw new AppException(
                ErrorCode.ASSET_URL_INVALID,
                ASSET_URL_INVALID_MESSAGE,
                { field },
            );
        }
    }
};
