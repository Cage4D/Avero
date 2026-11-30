import { BLOB_PUBLIC_HOST_SUFFIX } from '../common/enums/assets.js';
import { BLOB_READ_WRITE_TOKEN_PREFIX } from '../common/enums/storage.js';
import {
    uploadScope,
    type UploadScope,
    type UploadTarget,
} from './upload-path.js';

/** `vercel_blob_rw_<storeId>_<secret>` → the store id. */
export const blobStoreIdOf = (token: string): string | undefined => {
    if (!token.startsWith(BLOB_READ_WRITE_TOKEN_PREFIX)) return undefined;
    const [storeId] = token
        .slice(BLOB_READ_WRITE_TOKEN_PREFIX.length)
        .split('_');
    return storeId || undefined;
};

/** The public host serving a store's files (hostnames compare lower-case). */
export const blobPublicHost = (storeId: string): string =>
    `${storeId.toLowerCase()}${BLOB_PUBLIC_HOST_SUFFIX}`;

/**
 * Q-SE-13: the scope of a registered file URL, or undefined when it is not
 * exactly a path E-33 issues for this model, version and tier on our store:
 * `https://<host>/<model>/<version>/<model>-<tier>.<ext>`, character for character.
 */
export const issuedScopeOf = (
    url: string,
    host: string,
    target: Omit<UploadTarget, 'fileName'>,
): UploadScope | undefined => {
    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch {
        return undefined;
    }
    const path = parsed.pathname.slice(1);
    // The URL as sent must be its own canonical form: that rules out another
    // scheme or host, ports, credentials, queries, fragments, dot segments
    // and percent-encoding in one comparison.
    if (url !== `https://${host}/${path}`) return undefined;
    const fileName = path.split('/').at(-1) ?? '';
    const scope = uploadScope({ ...target, fileName });
    return scope?.pathname === path ? scope : undefined;
};
