/** S-17: binary glTF layout (glTF 2.0 spec §4.4). */
export const GLB_MAGIC = 0x46546c67; // 'glTF'
export const GLB_VERSION = 2;
export const GLB_CHUNK_JSON = 0x4e4f534a; // 'JSON'
export const GLB_HEADER_BYTES = 12;
export const GLB_CHUNK_HEADER_BYTES = 8;

/** Non-blocking findings E-34 records on an asset version (S-16). */
export enum AssetWarningCode {
    SIZE_BUDGET = 'SIZE_BUDGET',
    TIER_VARIANT_MISMATCH = 'TIER_VARIANT_MISMATCH',
}

export const ASSET_NOT_PUBLISHED = 'No 3D assets are live for this model yet.';

export const ASSET_VERSION_NOT_FOUND = 'Asset version not found';

export const ASSET_NOT_VERIFIED = 'Only a verified asset version can go live.';

/** A live version must carry these tiers; E-34 requires both at registration. */
export const LIVE_ASSET_INCOMPLETE =
    'The live asset version is missing a GLB tier';

/** D-12 tiers. `src/lib` cannot import the Prisma enum; the asset DTOs assert they match. */
export const ASSET_TIERS = ['desktop', 'mobile', 'poster'] as const;
export type AssetTierName = (typeof ASSET_TIERS)[number];

/** cuid ids of D-11 rows (Phase 3 §7). */
export const ASSET_VERSION_ID_PATTERN = /^[a-z0-9]+$/;

/** E-33 upload tiers: the D-12 file tiers plus the environment HDR (S-16). */
export enum UploadTier {
    desktop = 'desktop',
    mobile = 'mobile',
    poster = 'poster',
    environment = 'environment',
}

/** I-14 version label `YYYY.MM.N`: year, two-digit month, release from 1. */
export const ASSET_VERSION_LABEL_PATTERN = /^\d{4}\.(0[1-9]|1[0-2])\.[1-9]\d*$/;
export const ASSET_VERSION_LABEL_MAX_LENGTH = 16;

/** `<model>-environment.hdr` with the longest catalogue code fits. */
export const UPLOAD_FILE_NAME_MAX_LENGTH = 96;

/** S-16: one upload is at most 50 MB and its grant lasts 15 minutes. */
export const UPLOAD_MAX_BYTES = 50 * 1024 * 1024;
export const UPLOAD_TOKEN_TTL_MS = 15 * 60_000;

/** I-03: uploads are immutable, versioned paths, cached for a year. */
export const UPLOAD_CACHE_MAX_AGE_SECONDS = 31_536_000;

/**
 * S-16 file per tier: the only extensions a tier accepts and the content
 * types each may be uploaded as. Browsers report `.hdr` as either type.
 */
export const UPLOAD_FILE_TYPES: Readonly<
    Record<UploadTier, Readonly<Record<string, readonly string[]>>>
> = {
    [UploadTier.desktop]: { glb: ['model/gltf-binary'] },
    [UploadTier.mobile]: { glb: ['model/gltf-binary'] },
    [UploadTier.poster]: { mp4: ['video/mp4'], webp: ['image/webp'] },
    [UploadTier.environment]: {
        hdr: ['image/vnd.radiance', 'application/octet-stream'],
    },
};

/** The browser sends the file with one plain request of this method. */
export enum UploadHttpMethod {
    PUT = 'PUT',
}

export const VERSION_TAKEN =
    'This version label is already used for the model.';

export const UPLOAD_FILE_NAME_RULE = 'uploadFileName';

/** BR-34: GLB size budgets; over budget is a SIZE_BUDGET warning, not a refusal. */
export const GLB_SIZE_BUDGETS = {
    desktop: 15_000_000,
    mobile: 6_000_000,
} as const;

/** E-34 fetches and hashes every file within this budget (S-16 asks for 60 s overall). */
export const ASSET_REGISTER_TIMEOUT_MS = 45_000;

/** D-12 checksums are `sha256:<hex>`. */
export const CHECKSUM_PREFIX = 'sha256:';

/** I-13: the log event the "asset registration rejected" alert matches. */
export const ASSET_REJECTED_EVENT = 'asset_registration_rejected';

/** At most this many missing codes go into the alert log line. */
export const ASSET_REJECTED_LOG_CODES = 20;

/** Vercel Blob public URLs: `https://<storeId>.public.blob.vercel-storage.com/<pathname>`. */
export const BLOB_PUBLIC_HOST_SUFFIX = '.public.blob.vercel-storage.com';

export const ASSET_URL_INVALID_MESSAGE =
    'A file URL is not the path issued for this version.';
export const ASSET_FILE_MISSING_MESSAGE =
    'A file is missing from storage or its size differs.';
export const ASSET_INVALID_MESSAGE = 'A GLB file could not be read.';

/** Longest file URL E-34 accepts (our host plus an issued path fits well within). */
export const ASSET_URL_MAX_LENGTH = 512;
