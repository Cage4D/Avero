import { createHash, timingSafeEqual } from 'node:crypto';

const digest = (value: string): Buffer =>
    createHash('sha256').update(value, 'utf8').digest();

/**
 * Constant-time string equality (I-06). Both sides are hashed first, so the
 * buffers are always the same length and neither content nor length leaks
 * through timing.
 */
export const secretsEqual = (given: string, expected: string): boolean =>
    timingSafeEqual(digest(given), digest(expected));
