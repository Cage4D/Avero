/** Global JSON request body limit (Phase 7 §19). E-26 media uploads get their own. */
export const JSON_BODY_LIMIT = '1mb';

/** `JSON_BODY_LIMIT` in bytes, for tests that probe either side of it. */
export const JSON_BODY_LIMIT_BYTES = 1024 * 1024;
