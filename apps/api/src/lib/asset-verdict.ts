import { AssetWarningCode, GLB_SIZE_BUDGETS } from '../common/enums/assets.js';
import type { AssetWarning } from './asset-warnings.js';

export interface VerdictInput {
    /** Option codes in 3D-rendered categories sold on the model (S-16 step 5). */
    expected: readonly string[];
    variants: { desktop: readonly string[]; mobile: readonly string[] };
    bytes: { desktop: number; mobile: number };
}

export interface AssetVerdict {
    /** False → `rejected` (OD-05). */
    verified: boolean;
    /** Switchable on both tiers: desktop ∩ mobile. */
    variants: string[];
    missingCodes: string[];
    extraVariants: string[];
    warnings: AssetWarning[];
}

const sorted = (values: Iterable<string>) => [...new Set(values)].sort();

/**
 * S-16 steps 4–8 and I-14: a variant only one tier carries cannot be switched
 * on the other, so `variants` is the intersection and an expected code missing
 * on either tier rejects the version. Other tier differences, and GLBs over
 * their BR-34 budget, are warnings.
 */
export const assetVerdict = ({
    expected,
    variants,
    bytes,
}: VerdictInput): AssetVerdict => {
    const mobile = new Set(variants.mobile);
    const both = sorted(variants.desktop.filter((v) => mobile.has(v)));
    const all = new Set([...variants.desktop, ...variants.mobile]);
    const shared = new Set(both);
    const wanted = new Set(expected);

    const missingCodes = sorted(expected.filter((code) => !shared.has(code)));
    const extraVariants = sorted([...all].filter((v) => !wanted.has(v)));

    const warnings: AssetWarning[] = [];
    if (all.size !== shared.size) {
        warnings.push({ code: AssetWarningCode.TIER_VARIANT_MISMATCH });
    }
    for (const tier of ['desktop', 'mobile'] as const) {
        const budget = GLB_SIZE_BUDGETS[tier];
        if (bytes[tier] > budget) {
            warnings.push({
                code: AssetWarningCode.SIZE_BUDGET,
                tier,
                bytes: bytes[tier],
                budget,
            });
        }
    }

    return {
        verified: missingCodes.length === 0,
        variants: both,
        missingCodes,
        extraVariants,
        warnings,
    };
};
