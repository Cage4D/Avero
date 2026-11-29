import { detectConflicts } from './conflicts.js';
import { fixContext, fixPrice } from './fix-price.js';
import { compareConflicts } from './order.js';
import { priceOf } from './pricing.js';
import { resolve } from './resolve.js';
import { indexSnapshot } from './snapshot-index.js';
import type {
    Conflict,
    Fix,
    RulesSnapshot,
    ValidationResult,
} from './types.js';

/**
 * S-01: validate `selected` (the visitor's codes, in the order chosen) against one
 * trim's snapshot. Pure: no I/O, clock or randomness, and the order of the snapshot's
 * rules never changes the output. Business outcomes are conflicts, never exceptions.
 */
export const validateSelection = (
    snapshot: RulesSnapshot,
    selected: readonly string[],
): ValidationResult => {
    const index = indexSnapshot(snapshot);
    const resolution = resolve(index, selected);
    const price = priceOf(index, resolution.selected);
    // Conflicts often share a fix (several options needing one package): price each once.
    const context = fixContext(index, selected, resolution, price);
    const fixPrices = new Map<string, number>();
    const priceFix = (fix: Fix) => {
        const key = `${fix.add.join(',')}|${fix.remove.join(',')}`;
        const known = fixPrices.get(key);
        if (known !== undefined) return known;
        const delta = fixPrice(context, fix);
        fixPrices.set(key, delta);
        return delta;
    };
    const conflicts: Conflict[] = detectConflicts(index, resolution)
        .sort(compareConflicts)
        .map((draft) => ({ ...draft, fixPrice: priceFix(draft.fix) }));

    return {
        trim: snapshot.trim.code,
        valid: conflicts.length === 0,
        selected: index.sorted(resolution.selected),
        included: index.sorted(resolution.included),
        conflicts,
        price,
        rulesVersion: snapshot.rulesVersion,
    };
};
