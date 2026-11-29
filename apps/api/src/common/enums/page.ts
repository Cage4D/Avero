export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/** Longest id a keyset cursor carries (cuid and uuid both fit). */
export const CURSOR_ID_MAX_LENGTH = 64;

/** HKDF label separating the cursor key from the secret it is derived from. */
export const CURSOR_KEY_INFO = 'avero-cursor';
