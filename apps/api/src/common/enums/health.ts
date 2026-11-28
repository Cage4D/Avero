export enum HealthStatus {
    OK = 'ok',
    DEGRADED = 'degraded',
}

/** Result of one dependency ping. A timeout and a failure both report `error`; the reason goes to the logs. */
export enum DependencyStatus {
    OK = 'ok',
    ERROR = 'error',
}

/** S-22: the database must answer `SELECT 1` within this time. */
export const HEALTH_PING_TIMEOUT_MS = 1_000;

/** Readiness probe name for the Postgres ping, shared by `/ready` and E-08. */
export const POSTGRES_PROBE = 'postgres';

/** Reported when neither `APP_VERSION` nor `VERCEL_GIT_COMMIT_SHA` is set. */
export const UNKNOWN_VERSION = 'unknown';

export const PROBE_TIMED_OUT = 'probe timed out';
