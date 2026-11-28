import type { DraftConflict } from './types.js';

/** Byte order, never locale order, so output is identical on every machine. */
export const compareCodes = (a: string, b: string): number =>
    a < b ? -1 : a > b ? 1 : 0;

/** The other code in a conflict; a missing_required has none. */
const counterpart = (conflict: DraftConflict): string =>
    ('needs' in conflict ? conflict.needs : '') +
    ('conflictsWith' in conflict ? conflict.conflictsWith : '');

/** Step 8 and ruling 6: type (alphabetical), then option, then the other code. */
export const compareConflicts = (a: DraftConflict, b: DraftConflict): number =>
    compareCodes(a.type, b.type) ||
    compareCodes(a.option, b.option) ||
    compareCodes(counterpart(a), counterpart(b));

/** Order-independent key for a pair of codes, so mirrored excludes collapse. */
export const pairKey = (a: string, b: string): string =>
    a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
