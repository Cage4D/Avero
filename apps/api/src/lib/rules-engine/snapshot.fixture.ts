import type {
    RuleType,
    SelectionMode,
} from '../../common/enums/rules-engine.js';
import type {
    RulesSnapshot,
    SnapshotCategory,
    SnapshotOption,
    SnapshotRule,
} from './types.js';

export const BASE_PRICE = 1_000_000;

export const category = (
    code: string,
    selection: SelectionMode,
    required: boolean,
    sortOrder: number,
): SnapshotCategory => ({ code, selection, required, sortOrder });

export const option = (
    code: string,
    categoryCode: string,
    price: number,
    sortOrder: number,
    isDefault = false,
): SnapshotOption => ({
    code,
    category: categoryCode,
    price,
    isDefault,
    sortOrder,
});

export const ruleMessage = (
    type: RuleType,
    from: string,
    to: string | null,
): string => `${from} ${type} ${to ?? 'itself'}`;

export const rule = (
    type: RuleType,
    from: string,
    to: string | null,
): SnapshotRule => ({
    type,
    option: from,
    target: to,
    message: ruleMessage(type, from, to),
});

/**
 * A small catalogue for single-behaviour tests:
 * - `a` single, required: a1 (default, 0), a2 (100), a3 (300);
 * - `b` single, optional, no default: b1 (10), b2 (20);
 * - `m` multi, optional: m1 (1 000), m2 (2 000), m3 (3 000);
 * - `r` single, required, no default: r1 (5), r2 (7).
 */
export const testSnapshot = (
    rules: SnapshotRule[] = [],
    overrides: Partial<RulesSnapshot> = {},
): RulesSnapshot => ({
    trim: { code: 'test-trim', basePrice: BASE_PRICE },
    rulesVersion: 1,
    categories: [
        category('a', 'single', true, 1),
        category('b', 'single', false, 2),
        category('m', 'multi', false, 3),
    ],
    options: [
        option('a1', 'a', 0, 1, true),
        option('a2', 'a', 100, 2),
        option('a3', 'a', 300, 3),
        option('b1', 'b', 10, 1),
        option('b2', 'b', 20, 2),
        option('m1', 'm', 1_000, 1),
        option('m2', 'm', 2_000, 2),
        option('m3', 'm', 3_000, 3),
    ],
    rules,
    ...overrides,
});

/** `testSnapshot` plus the required, default-less category `r`. */
export const withRequiredCategory = (rules: SnapshotRule[] = []) => {
    const base = testSnapshot(rules);
    return testSnapshot(rules, {
        categories: [...base.categories, category('r', 'single', true, 4)],
        options: [
            ...base.options,
            option('r1', 'r', 5, 1),
            option('r2', 'r', 7, 2),
        ],
    });
};
