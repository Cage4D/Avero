export const UNIQUE_VIOLATION = 'P2002';

export const RECORD_NOT_FOUND = 'P2025';

export const FOREIGN_KEY_VIOLATION = 'P2003';

/** Prisma codes meaning the database could not be reached or the pool ran dry. */
export const CONNECTION_ERROR_CODES: readonly string[] = [
    'P1001',
    'P1002',
    'P1008',
    'P1017',
    'P2024',
];

/**
 * Network and Postgres codes on a raw driver error that `@prisma/adapter-pg`
 * passes through unwrapped (inside an interactive `$transaction`): the
 * database is unreachable, so the answer is 503, not 500 (Q-ER-04).
 * 57P01 is admin shutdown, 57P03 is "cannot connect now".
 */
export const NETWORK_ERROR_CODES: readonly string[] = [
    'ECONNREFUSED',
    'ECONNRESET',
    'ETIMEDOUT',
    'ENOTFOUND',
    'EAI_AGAIN',
    'EPIPE',
    '57P01',
    '57P03',
];
