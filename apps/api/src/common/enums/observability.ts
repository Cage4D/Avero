export const REQUEST_ID_HEADER = 'X-Request-ID';

export const REQUEST_ID_HEADER_LOWER = 'x-request-id';

export const MAX_REQUEST_ID_LENGTH = 128;

export const DEFAULT_SERVICE_NAME = 'avero-api';

export const METRICS_PATH = '/metrics';

export const READY_PATH = '/ready';

export const AUTHORIZATION_HEADER = 'Authorization';

export const CONTENT_TYPE_HEADER = 'Content-Type';

/** HKDF label separating the log IP-hash key from the JWT signing key (I-13). */
export const LOG_HASH_KEY_INFO = 'avero/log-ip-hash/v1';

export const IP_HASH_HEX_LENGTH = 16;

export const UNKNOWN_IP_HASH = 'unknown';

/** pino-http binds the request id under this key on every request log line (Q-OB-02). */
export const REQUEST_LOG_ID_KEY = 'requestId';

export const REQUEST_SERVED_MESSAGE = 'request served';

export const REQUEST_FAILED_MESSAGE = 'request failed';

/** DI token for the pino-http access-log middleware `configureApp` mounts first. */
export const ACCESS_LOG = 'ACCESS_LOG';

/** Tracer for spans the app starts itself (alerts, crashes). */
export const APP_TRACER = 'avero-api';

/** Span attribute carrying the request id on a recorded 5xx (I-13, Q-OB-03). */
export const REQUEST_ID_ATTRIBUTE = 'request.id';

/** Span recorded when the process is about to die (I-13). */
export const CRASH_SPAN = 'process.crash';

export const CRASH_ORIGIN_ATTRIBUTE = 'crash.origin';

/** Exception message recorded when something other than an Error is thrown. */
export const NON_ERROR_EXCEPTION = 'Non-error exception thrown';

/**
 * Named spans the Grafana alerts count through span metrics
 * (`traces_spanmetrics_calls_total{span_name=...}`; docs/alerts.md).
 */
export enum AlertSpan {
    ASSET_REGISTRATION_REJECTED = 'alert.asset_registration_rejected',
    REFRESH_TOKEN_REUSE = 'alert.refresh_token_reuse',
    RETENTION_COMPLETED = 'job.enquiry_retention',
}

/** BR-25: attributes dropped before export, by exact key. */
export const SCRUB_DROPPED_KEYS: readonly string[] = [
    'client.address',
    'network.peer.address',
    'net.peer.ip',
    'http.client_ip',
    'user_agent.original',
    'http.user_agent',
    'url.query',
];

/** BR-25: attributes dropped before export, by key prefix. */
export const SCRUB_DROPPED_PREFIXES: readonly string[] = [
    'enduser.',
    'http.request.header.',
    'http.response.header.',
];

/** BR-25: URL attributes whose query string and fragment are cut. */
export const SCRUB_URL_KEYS: readonly string[] = [
    'url.full',
    'http.url',
    'http.target',
];

export const EMAIL_MASK = '[email]';

export const TOKEN_MASK = '[token]';
