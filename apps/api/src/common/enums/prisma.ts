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
