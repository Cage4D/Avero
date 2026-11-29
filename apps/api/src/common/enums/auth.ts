export const PASSWORD_MIN_LENGTH = 8;

export const PASSWORD_MAX_LENGTH = 72;

export const INVALID_CREDENTIALS = 'Invalid credentials';

/** bcrypt work factor (Q-SE-03: at least 12). */
export const BCRYPT_COST = 12;

/** Login accepts up to 128 characters (E-12); bcrypt compares the first 72 bytes. */
export const LOGIN_PASSWORD_MAX_LENGTH = 128;

/** Session cookies (I-02). */
export const ACCESS_COOKIE = 'avero_admin_at';

export const REFRESH_COOKIE = 'avero_admin_rt';

/** Controller path of E-12 to E-15; the refresh cookie is scoped to it. */
export const ADMIN_AUTH_ROUTE = 'admin/auth';

export const JWT_ISSUER = 'avero-api';

export const JWT_AUDIENCE = 'avero-admin';

/** Refresh tokens are 256 random bits (S-18). */
export const REFRESH_TOKEN_BYTES = 32;

/** Interactive transaction timeout for session rotation (Phase 7 §7). */
export const SESSION_TX_TIMEOUT_MS = 5_000;

export const DEFAULT_ACCESS_TOKEN_TTL = 900;

export const DEFAULT_REFRESH_TOKEN_TTL = 604_800;

export const DEFAULT_SESSION_ABSOLUTE_TTL = 2_592_000;

export const SESSION_EXPIRED = 'Session expired';

export const UNAUTHORIZED = 'Authentication required';

export const ORIGIN_FORBIDDEN = 'Request origin is not allowed';
