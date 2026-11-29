/** Vercel Blob read-write tokens start with this (I-03, I-04). */
export const BLOB_READ_WRITE_TOKEN_PREFIX = 'vercel_blob_rw_';

/** I-04: each storage call gives up after this long; no retry inside a request. */
export const BLOB_REQUEST_TIMEOUT_MS = 10_000;

export const STORAGE_NOT_CONFIGURED = 'BLOB_READ_WRITE_TOKEN is not set';

/** 3D assets are served to every visitor from the CDN (I-05). */
export const ASSET_BLOB_ACCESS = 'public';
