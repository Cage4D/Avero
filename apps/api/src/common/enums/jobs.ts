const DAY_MS = 24 * 60 * 60 * 1000;

/** S-10: enquiries are kept this long (a privacy promise, I-06). */
export const ENQUIRY_RETENTION_MS = 90 * DAY_MS;

/** S-10: expired or revoked admin sessions are kept this long for audit. */
export const SESSION_RETENTION_MS = 30 * DAY_MS;

/** S-10: enquiries deleted per statement. */
export const RETENTION_BATCH_SIZE = 500;

/** S-10: stop starting batches after this long; the rest goes next run (I-06, 60 s function cap). */
export const RETENTION_BUDGET_MS = 50_000;

/** Phase 4 §11: internal routes Vercel Cron calls (I-06, I-07). */
export const CRON_ROUTE = 'internal/cron';
export const CRON_RETENTION_PATH = 'enquiry-retention';
export const CRON_PUBLISH_PATH = 'publish-articles';

/** Vercel sends `Authorization: Bearer <CRON_SECRET>`; Vercel advises 16+ characters. */
export const CRON_SECRET_MIN_LENGTH = 16;
export const BEARER_PREFIX = 'Bearer ';

export const CRON_UNAUTHORIZED = 'Missing or invalid cron secret';
