/** S-06 / BR-14: `AV-` + 8 symbols; no 0, 1, O, I or L. */
export const AVERO_CODE_PREFIX = 'AV-';

export const AVERO_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export const AVERO_CODE_LENGTH = 8;

export const AVERO_CODE_PATTERN = new RegExp(
    `^${AVERO_CODE_PREFIX}[${AVERO_CODE_ALPHABET}]{${AVERO_CODE_LENGTH}}$`,
);

/** S-07: insert attempts before CODE_GENERATION_FAILED. */
export const AVERO_CODE_MAX_ATTEMPTS = 5;

/** DI token for the S-06 random source: crypto in production, a fixed source in tests. */
export const AVERO_CODE_RANDOM = Symbol('AVERO_CODE_RANDOM');

export const BUILDS_ROUTE = 'builds';

/** One message for a malformed and an unknown code (Q-ER-07). */
export const BUILD_NOT_FOUND = 'Build not found';

export const CONFIGURATION_INVALID =
    'The selection is not a valid configuration.';

export const CODE_GENERATION_FAILED = 'Could not allocate an AVERO Code.';
