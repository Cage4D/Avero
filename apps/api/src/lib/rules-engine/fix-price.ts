import { priceOf } from './pricing.js';
import { resolve } from './resolve.js';
import type { SnapshotIndex } from './snapshot-index.js';
import type { Fix, Price } from './types.js';

/**
 * Step 7 (ruling 5): apply the fix to the visitor's input, re-run steps 1–3 and S-02,
 * and return the change in total. Removed codes are also barred from returning as
 * defaults, so removing a default really removes it. Steps 4–6 are not re-run.
 */
export const fixPrice = (
    index: SnapshotIndex,
    input: readonly string[],
    fix: Fix,
    current: Price,
): number => {
    const removed = new Set(fix.remove);
    const applied = [...input.filter((code) => !removed.has(code)), ...fix.add];
    const { selected } = resolve(index, applied, removed);
    return priceOf(index, selected).total - current.total;
};
