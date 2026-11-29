import { randomBytes } from 'node:crypto';
import {
    AVERO_CODE_ALPHABET,
    AVERO_CODE_LENGTH,
    AVERO_CODE_PATTERN,
    AVERO_CODE_PREFIX,
} from '../common/enums/builds.js';

/** Returns `size` random bytes. Injected so tests can force codes (S-06 purity). */
export type RandomSource = (size: number) => Uint8Array;

export const cryptoRandomSource: RandomSource = (size) => randomBytes(size);

const SYMBOLS = AVERO_CODE_ALPHABET.length;

/** 248 = 31 × 8: bytes at or above it are rejected so `mod 31` stays unbiased. */
export const ACCEPT_BELOW = Math.floor(256 / SYMBOLS) * SYMBOLS;

/** S-06: `AV-` + 8 symbols drawn by rejection sampling. */
export function generateAveroCode(random: RandomSource): string {
    let body = '';
    while (body.length < AVERO_CODE_LENGTH) {
        for (const byte of random(AVERO_CODE_LENGTH - body.length)) {
            if (byte < ACCEPT_BELOW) {
                body += AVERO_CODE_ALPHABET[byte % SYMBOLS];
            }
        }
    }
    return AVERO_CODE_PREFIX + body;
}

/**
 * S-06: upper-case, strip whitespace, add `AV-` when missing. Returns the
 * canonical code, or null when the input cannot be an AVERO Code.
 */
export function parseAveroCode(input: string): string | null {
    const compact = input.replace(/\s+/g, '').toUpperCase();
    const code = compact.startsWith(AVERO_CODE_PREFIX)
        ? compact
        : AVERO_CODE_PREFIX + compact;
    return AVERO_CODE_PATTERN.test(code) ? code : null;
}
