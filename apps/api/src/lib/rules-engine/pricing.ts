import { Currency } from '../../common/enums/catalogue.js';
import { PRICE_CEILING } from '../../common/enums/rules-engine.js';
import type { SnapshotIndex } from './snapshot-index.js';
import type { Price } from './types.js';

/** Thrown when a total would leave the 32-bit integer range; the filter answers INTERNAL_ERROR. */
export class PriceOverflowError extends RangeError {
    constructor(total: number) {
        super(`Price total ${total} reaches the ${PRICE_CEILING} ceiling`);
        this.name = PriceOverflowError.name;
    }
}

/** The S-02 overflow guard (ruling 10): a total must stay below 2³¹−1. */
export const totalWithinCeiling = (total: number): number => {
    if (total >= PRICE_CEILING) throw new PriceOverflowError(total);
    return total;
};

/**
 * S-02: base + Σ price over S. Included options (I) are never passed in, so they
 * are never charged (BR-12). Prices are validated as integer cents by the index.
 */
export const priceOf = (
    index: SnapshotIndex,
    selected: Iterable<string>,
): Price => {
    const base = index.snapshot.trim.basePrice;
    let options = 0;
    for (const code of selected) options += index.option(code).price;
    const total = totalWithinCeiling(base + options);
    return { base, options, total, currency: Currency.EUR };
};
