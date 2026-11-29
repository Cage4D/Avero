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
