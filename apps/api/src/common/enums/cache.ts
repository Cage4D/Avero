export const STATS_CACHE_TTL_SECONDS = 30;

export const STATS_CACHE_VERSION_KEY = 'stats:users:version';

export const THROTTLE_TTL_MS = 60_000;

export const DEFAULT_THROTTLE_LIMIT = 100;

export const AUTH_THROTTLE_LIMIT = 10;

export const CACHE_CONTROL_HEADER = 'Cache-Control';

export const ETAG_HEADER = 'ETag';

export const NO_STORE = 'no-store';

/** HTTP cache classes from Phase 4 §1 caching; any route without one is `no-store`. */
export const CACHE_CLASSES = {
    catalogue:
        'public, max-age=60, s-maxage=300, stale-while-revalidate=86400',
    manifest: 'public, max-age=60, s-maxage=60',
    build: 'public, max-age=60',
    journal: 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600',
} as const;

export type CacheClassName = keyof typeof CACHE_CLASSES;

export const CACHE_CLASS_METADATA = 'avero:cache-class';

export const ETAG_OUTSIDE_REQUEST =
    'EtagContext.set was called outside a request handled by CacheHeadersInterceptor';
