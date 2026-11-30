import {
    EMAIL_MASK,
    SCRUB_DROPPED_KEYS,
    SCRUB_DROPPED_PREFIXES,
    SCRUB_URL_KEYS,
    TOKEN_MASK,
} from '../common/enums/observability.js';

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;

/** Bearer credentials, JWTs (three base64url parts) and Blob read-write tokens. */
const TOKENS = [
    /Bearer\s+[A-Za-z0-9._~+/=-]+/gi,
    /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g,
    /vercel_blob_rw_[A-Za-z0-9_]+/g,
];

const QUERY_OR_FRAGMENT = /[?#]/;

/** BR-25: true for an attribute that must never leave the process. */
export const isDroppedAttribute = (key: string): boolean =>
    SCRUB_DROPPED_KEYS.includes(key) ||
    SCRUB_DROPPED_PREFIXES.some((prefix) => key.startsWith(prefix));

/** Masks every email and token in free text (messages, stacks, SQL). */
export const maskSecrets = (text: string): string =>
    TOKENS.reduce(
        (masked, token) => masked.replace(token, TOKEN_MASK),
        text.replace(EMAIL, EMAIL_MASK),
    );

/** BR-25 for one string attribute: URLs lose their query, then secrets are masked. */
export const scrubText = (key: string, value: string): string => {
    if (!SCRUB_URL_KEYS.includes(key)) return maskSecrets(value);
    const cut = value.search(QUERY_OR_FRAGMENT);
    return maskSecrets(cut === -1 ? value : value.slice(0, cut));
};
