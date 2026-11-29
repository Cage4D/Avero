const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/** Named route limits from the Phase 4 §3 endpoint index (S-19). */
export enum RateLimitPolicy {
    BUILD_READ = 'build-read',
    CONFIGURATOR_VALIDATE = 'configurator-validate',
    BUILD_SAVE = 'build-save',
    ENQUIRY = 'enquiry',
    ADMIN_LOGIN = 'admin-login',
    ADMIN_REFRESH = 'admin-refresh',
    MEDIA_UPLOAD = 'media-upload',
    ASSET_UPLOAD_TOKEN = 'asset-upload-token',
}

/** What a route does when the rate-limit store is unreachable (S-19). */
export enum RateLimitFailMode {
    /** Let the request through and log a warning. */
    OPEN = 'open',
    /** Refuse with SERVICE_UNAVAILABLE. */
    CLOSED = 'closed',
}

/** Who a limit counts: IP and EMAIL by `RateLimitGuard`, ADMIN by `AdminRateLimitGuard`. */
export enum RateLimitSubject {
    IP = 'ip',
    EMAIL = 'email',
    ADMIN = 'admin',
}

export interface RateLimitPolicyConfig {
    /** Endpoint the limit belongs to, for traceability to Phase 4. */
    endpoint: string;
    limit: number;
    ttlMs: number;
    failMode: RateLimitFailMode;
    subjects: readonly RateLimitSubject[];
}

export const RATE_LIMIT_POLICIES: Record<
    RateLimitPolicy,
    RateLimitPolicyConfig
> = {
    [RateLimitPolicy.BUILD_READ]: {
        endpoint: 'E-05',
        limit: 120,
        ttlMs: MINUTE_MS,
        failMode: RateLimitFailMode.OPEN,
        subjects: [RateLimitSubject.IP],
    },
    [RateLimitPolicy.CONFIGURATOR_VALIDATE]: {
        endpoint: 'E-09',
        limit: 120,
        ttlMs: MINUTE_MS,
        failMode: RateLimitFailMode.OPEN,
        subjects: [RateLimitSubject.IP],
    },
    [RateLimitPolicy.BUILD_SAVE]: {
        endpoint: 'E-10',
        limit: 20,
        ttlMs: HOUR_MS,
        failMode: RateLimitFailMode.OPEN,
        subjects: [RateLimitSubject.IP],
    },
    [RateLimitPolicy.ENQUIRY]: {
        endpoint: 'E-11',
        limit: 5,
        ttlMs: HOUR_MS,
        failMode: RateLimitFailMode.OPEN,
        subjects: [RateLimitSubject.IP],
    },
    [RateLimitPolicy.ADMIN_LOGIN]: {
        endpoint: 'E-12',
        limit: 10,
        ttlMs: 15 * MINUTE_MS,
        failMode: RateLimitFailMode.CLOSED,
        subjects: [RateLimitSubject.IP, RateLimitSubject.EMAIL],
    },
    [RateLimitPolicy.ADMIN_REFRESH]: {
        endpoint: 'E-14',
        limit: 60,
        ttlMs: HOUR_MS,
        failMode: RateLimitFailMode.OPEN,
        subjects: [RateLimitSubject.IP],
    },
    [RateLimitPolicy.MEDIA_UPLOAD]: {
        endpoint: 'E-26',
        limit: 60,
        ttlMs: HOUR_MS,
        failMode: RateLimitFailMode.OPEN,
        subjects: [RateLimitSubject.ADMIN],
    },
    [RateLimitPolicy.ASSET_UPLOAD_TOKEN]: {
        endpoint: 'E-33',
        limit: 60,
        ttlMs: HOUR_MS,
        failMode: RateLimitFailMode.OPEN,
        subjects: [RateLimitSubject.ADMIN],
    },
};

/** OD-01: `app` enforces limits through the throttler store; `firewall` leaves them to platform rules. */
export enum RateLimitMode {
    APP = 'app',
    FIREWALL = 'firewall',
}

export const RATE_LIMIT_POLICY_METADATA = 'avero:rate-limit-policy';

/** I-09: each store call gives up after this long and counts as the store being down. */
export const RATE_LIMIT_STORE_TIMEOUT_MS = 150;

export const RATE_LIMIT_STORE_TIMED_OUT = 'rate-limit store timed out';

/** Headers the throttler sets; exposed through CORS so the frontend can read them. */
export const RATE_LIMIT_RESPONSE_HEADERS = [
    'Retry-After',
    'X-RateLimit-Limit',
    'X-RateLimit-Remaining',
    'X-RateLimit-Reset',
] as const;
