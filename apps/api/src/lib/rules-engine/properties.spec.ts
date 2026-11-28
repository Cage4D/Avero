import fc from 'fast-check';
import {
    RULE_TYPES,
    SELECTION_MODES,
} from '../../common/enums/rules-engine.js';
import { validateSelection } from './index.js';
import type { RulesSnapshot, ValidationResult } from './types.js';

const RUNS = 300;

/** Random but well-formed snapshots: every reference resolves, no self-referencing rule. */
const snapshotArb: fc.Arbitrary<RulesSnapshot> = fc
    .array(
        fc.record({
            selection: fc.constantFrom(...SELECTION_MODES),
            required: fc.boolean(),
            sortOrder: fc.nat(3),
        }),
        { minLength: 1, maxLength: 5 },
    )
    .chain((cats) => {
        const categories = cats.map((c, i) => ({ code: `c${i}`, ...c }));
        const optionArb = fc.record({
            category: fc.constantFrom(...categories.map((c) => c.code)),
            price: fc.nat(100_000),
            isDefault: fc.boolean(),
            sortOrder: fc.nat(3),
        });
        return fc
            .array(optionArb, { minLength: 1, maxLength: 12 })
            .chain((opts) => {
                const options = opts.map((o, i) => ({ code: `o${i}`, ...o }));
                const codes = options.map((o) => o.code);
                const ruleArb = fc
                    .record({
                        type: fc.constantFrom(...RULE_TYPES),
                        option: fc.constantFrom(...codes),
                        target: fc.option(fc.constantFrom(...codes), {
                            nil: null,
                        }),
                    })
                    .filter(
                        (r) =>
                            r.option !== r.target &&
                            (r.target !== null || r.type === 'default'),
                    )
                    .map((r) => ({ ...r, message: `${r.option} ${r.type}` }));
                return fc.record({
                    trim: fc.constant({
                        code: 'gen-trim',
                        basePrice: 1_000_000,
                    }),
                    rulesVersion: fc.nat(10),
                    categories: fc.constant(categories),
                    options: fc.constant(options),
                    rules: fc.array(ruleArb, { maxLength: 20 }),
                });
            });
    });

const caseArb = snapshotArb.chain((snapshot) =>
    fc.record({
        snapshot: fc.constant(snapshot),
        selected: fc.array(
            fc.constantFrom(...snapshot.options.map((o) => o.code)),
            { maxLength: 8 },
        ),
        reordered: fc.record({
            categories: fc.shuffledSubarray(snapshot.categories, {
                minLength: snapshot.categories.length,
            }),
            options: fc.shuffledSubarray(snapshot.options, {
                minLength: snapshot.options.length,
            }),
            rules: fc.shuffledSubarray(snapshot.rules, {
                minLength: snapshot.rules.length,
            }),
        }),
    }),
);

const membersByCategory = (
    snapshot: RulesSnapshot,
    result: ValidationResult,
) => {
    const counts = new Map<string, number>();
    for (const code of [...result.selected, ...result.included]) {
        const found = snapshot.options.find((o) => o.code === code);
        if (found)
            counts.set(found.category, (counts.get(found.category) ?? 0) + 1);
    }
    return counts;
};

describe('rules engine properties', () => {
    it('gives byte-identical output whatever the snapshot order (Q-RE-16)', () => {
        fc.assert(
            fc.property(caseArb, ({ snapshot, selected, reordered }) => {
                const original = JSON.stringify(
                    validateSelection(snapshot, selected),
                );
                const shuffled = JSON.stringify(
                    validateSelection({ ...snapshot, ...reordered }, selected),
                );
                expect(shuffled).toBe(original);
            }),
            { numRuns: RUNS },
        );
    });

    it('a valid result has at most one per single category, one per required, and every requires met (Q-RE-17)', () => {
        fc.assert(
            fc.property(caseArb, ({ snapshot, selected }) => {
                const result = validateSelection(snapshot, selected);
                fc.pre(result.valid);
                const counts = membersByCategory(snapshot, result);
                const members = new Set([
                    ...result.selected,
                    ...result.included,
                ]);
                for (const c of snapshot.categories) {
                    const n = counts.get(c.code) ?? 0;
                    if (c.selection === 'single')
                        expect(n).toBeLessThanOrEqual(1);
                    if (c.required) expect(n).toBeGreaterThanOrEqual(1);
                }
                for (const r of snapshot.rules) {
                    if (r.type === 'requires' && members.has(r.option))
                        expect(members.has(r.target ?? '')).toBe(true);
                    if (r.type === 'excludes' && members.has(r.option))
                        expect(members.has(r.target ?? '')).toBe(false);
                }
            }),
            { numRuns: RUNS },
        );
    });
});
