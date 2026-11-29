import type { RulesSnapshot } from '../rules-engine/types.js';
import { invariantIssues } from './invariants.js';

type Option = RulesSnapshot['options'][number];
type Rule = RulesSnapshot['rules'][number];

const option = (code: string, category: string, isDefault = false): Option => ({
    code,
    category,
    price: 0,
    isDefault,
    sortOrder: 0,
});
const rule = (type: Rule['type'], o: string, target: string | null): Rule => ({
    type,
    option: o,
    target,
    message: 'm',
});

const snapshot = (
    options: Option[],
    rules: Rule[] = [],
    categories: RulesSnapshot['categories'] = [
        { code: 'paint', selection: 'single', required: true, sortOrder: 1 },
        { code: 'wheels', selection: 'single', required: true, sortOrder: 2 },
        { code: 'package', selection: 'multi', required: false, sortOrder: 3 },
    ],
): RulesSnapshot => ({
    trim: { code: 'gt-launch', basePrice: 1 },
    rulesVersion: 1,
    categories,
    options,
    rules,
});

const VALID = [
    option('paint-black', 'paint', true),
    option('paint-red', 'paint'),
    option('wheel-20', 'wheels', true),
    option('wheel-21', 'wheels'),
    option('pkg-a', 'package'),
    option('pkg-b', 'package'),
];

// INV-02 (Q-DI-09 unit side)
describe('invariantIssues', () => {
    it('accepts a configurable trim', () => {
        expect(invariantIssues(snapshot(VALID))).toEqual([]);
    });

    it('requires exactly one default in each single-select category', () => {
        const none = VALID.map((o) =>
            o.code === 'paint-black' ? { ...o, isDefault: false } : o,
        );
        const two = VALID.map((o) =>
            o.code === 'paint-red' ? { ...o, isDefault: true } : o,
        );
        expect(invariantIssues(snapshot(none))).toEqual([
            {
                kind: 'defaultCount',
                trim: 'gt-launch',
                category: 'paint',
                codes: [],
            },
        ]);
        expect(invariantIssues(snapshot(two))).toEqual([
            {
                kind: 'defaultCount',
                trim: 'gt-launch',
                category: 'paint',
                codes: ['paint-black', 'paint-red'],
            },
        ]);
    });

    it('lets an optional single-select category have no default, but not two', () => {
        const categories = [
            {
                code: 'interior',
                selection: 'single' as const,
                required: false,
                sortOrder: 1,
            },
        ];
        expect(
            invariantIssues(
                snapshot([option('trim-a', 'interior')], [], categories),
            ),
        ).toEqual([]);
        expect(
            invariantIssues(
                snapshot(
                    [
                        option('trim-a', 'interior', true),
                        option('trim-b', 'interior', true),
                    ],
                    [],
                    categories,
                ),
            ),
        ).toEqual([
            {
                kind: 'defaultCount',
                trim: 'gt-launch',
                category: 'interior',
                codes: ['trim-a', 'trim-b'],
            },
        ]);
    });

    it('counts a targetless default rule as a default (S-01 ruling 1)', () => {
        const none = VALID.map((o) =>
            o.code === 'wheel-20' ? { ...o, isDefault: false } : o,
        );
        expect(
            invariantIssues(
                snapshot(none, [rule('default', 'wheel-21', null)]),
            ),
        ).toEqual([]);
        expect(
            invariantIssues(
                snapshot(none, [rule('default', 'pkg-a', 'wheel-21')]),
            ),
        ).toEqual([
            expect.objectContaining({
                kind: 'defaultCount',
                category: 'wheels',
            }),
        ]);
    });

    it('does not require defaults in multi-select categories', () => {
        expect(
            invariantIssues(snapshot(VALID)).some(
                (i) => i.category === 'package',
            ),
        ).toBe(false);
    });

    it('flags a required category offered without options', () => {
        expect(
            invariantIssues(
                snapshot(
                    VALID.filter((o) => o.category !== 'package'),
                    [],
                    [
                        {
                            code: 'package',
                            selection: 'multi',
                            required: true,
                            sortOrder: 3,
                        },
                    ],
                ),
            ),
        ).toEqual([
            {
                kind: 'missingRequired',
                trim: 'gt-launch',
                category: 'package',
                codes: [],
            },
        ]);
    });

    it('flags includes that force two options into one single-select category (ruling 4)', () => {
        const rules = [
            rule('includes', 'pkg-a', 'wheel-21'),
            rule('includes', 'pkg-a', 'pkg-b'),
            rule('includes', 'pkg-b', 'wheel-20'),
        ];
        expect(invariantIssues(snapshot(VALID, rules))).toEqual([
            {
                kind: 'includesClash',
                trim: 'gt-launch',
                category: 'wheels',
                codes: ['pkg-a', 'wheel-20', 'wheel-21'],
            },
        ]);
    });

    it('flags an excludes rule between two options one option includes (ruling 4)', () => {
        const rules = [
            rule('includes', 'pkg-a', 'pkg-b'),
            rule('includes', 'pkg-a', 'wheel-21'),
            rule('excludes', 'pkg-b', 'wheel-21'),
        ];
        expect(invariantIssues(snapshot(VALID, rules))).toEqual([
            {
                kind: 'includesExcluded',
                trim: 'gt-launch',
                codes: ['pkg-a', 'pkg-b', 'wheel-21'],
            },
        ]);
    });

    it('tolerates an includes cycle without looping', () => {
        const rules = [
            rule('includes', 'pkg-a', 'pkg-b'),
            rule('includes', 'pkg-b', 'pkg-a'),
        ];
        expect(invariantIssues(snapshot(VALID, rules))).toEqual([]);
    });
});
