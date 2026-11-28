import {
    RULE_TYPES,
    RULES_ENGINE_BUDGET_OPTIONS,
    RULES_ENGINE_BUDGET_RULES,
} from '../../common/enums/rules-engine.js';
import type { RulesSnapshot } from './types.js';

const CATEGORIES = 20;
const SELECTED = 15;

/** mulberry32: a tiny seeded PRNG, so the budget snapshot is the same on every run. */
const seeded = (seed: number) => () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
};

/** The S-01 budget case: 200 options and 500 rules, plus a 15-code selection. */
export const budgetCase = (seed = 42) => {
    const random = seeded(seed);
    const pick = <T>(items: readonly T[]): T =>
        items[Math.floor(random() * items.length)];

    const categories = Array.from({ length: CATEGORIES }, (_, i) => ({
        code: `cat-${i}`,
        selection: i % 2 === 0 ? ('single' as const) : ('multi' as const),
        required: i % 4 === 0,
        sortOrder: i,
    }));
    const options = Array.from(
        { length: RULES_ENGINE_BUDGET_OPTIONS },
        (_, i) => ({
            code: `opt-${i}`,
            category: categories[i % CATEGORIES].code,
            price: Math.floor(random() * 500_000),
            isDefault: i < CATEGORIES,
            sortOrder: Math.floor(i / CATEGORIES),
        }),
    );
    const codes = options.map((o) => o.code);
    const rules: RulesSnapshot['rules'] = [];
    while (rules.length < RULES_ENGINE_BUDGET_RULES) {
        const option = pick(codes);
        const target = pick(codes);
        if (option !== target)
            rules.push({
                type: pick(RULE_TYPES),
                option,
                target,
                message: 'm',
            });
    }
    const snapshot: RulesSnapshot = {
        trim: { code: 'budget-trim', basePrice: 10_000_000 },
        rulesVersion: 1,
        categories,
        options,
        rules,
    };
    const selected = Array.from({ length: SELECTED }, () => pick(codes));
    return { snapshot, selected };
};

const WARMUP_RUNS = 50;
const MEASURED_RUNS = 200;
const P95 = 0.95;
const NS_PER_MS = 1_000_000;

/** Median and p95 of 200 timed runs after a 50-run warm-up. */
export const measureBudgetCase = (
    run: (snapshot: RulesSnapshot, selected: string[]) => unknown,
) => {
    const { snapshot, selected } = budgetCase();
    for (let i = 0; i < WARMUP_RUNS; i++) run(snapshot, selected);
    const samples: number[] = [];
    for (let i = 0; i < MEASURED_RUNS; i++) {
        const start = process.hrtime.bigint();
        run(snapshot, selected);
        samples.push(Number(process.hrtime.bigint() - start) / NS_PER_MS);
    }
    samples.sort((a, b) => a - b);
    return {
        medianMs: samples[Math.floor(samples.length / 2)],
        p95Ms: samples[Math.floor(samples.length * P95)],
    };
};
