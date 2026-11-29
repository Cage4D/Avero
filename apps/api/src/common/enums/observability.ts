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
