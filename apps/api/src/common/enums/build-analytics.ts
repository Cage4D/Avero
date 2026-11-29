/** E-20 defaults and bounds (Phase 4 §6). */
export const POPULAR_DEFAULT_DAYS = 30;
export const POPULAR_DEFAULT_CATEGORIES = ['paint', 'wheels'] as const;
export const POPULAR_DEFAULT_TOP = 5;
export const POPULAR_MIN_TOP = 1;
export const POPULAR_MAX_TOP = 20;
/** Keeps the unnest bounded; the spec sets no limit (owner decision). */
export const POPULAR_MAX_WINDOW_DAYS = 366;
/** At most this many categories in one E-20 request (there are four today). */
export const POPULAR_MAX_CATEGORIES = 20;
/** `share` is rounded to this many decimals (0.408 in the spec example). */
export const SHARE_DECIMALS = 3;

/** `YYYY-MM-DD`, read as UTC midnight (Phase 3 §7). */
export const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const WINDOW_ORDER_MESSAGE = '`from` must be before `to`';
export const WINDOW_TOO_LONG_MESSAGE = `The window may span at most ${POPULAR_MAX_WINDOW_DAYS} days`;
