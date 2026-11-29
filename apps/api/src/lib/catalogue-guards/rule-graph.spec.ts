import { ruleIssues, type GuardRule } from './rule-graph.js';

const CATEGORY = new Map([
    ['a', 'paint'],
    ['b', 'wheels'],
    ['c', 'interior'],
    ['d', 'package'],
    ['e', 'package'],
    ['p1', 'paint'],
    ['p2', 'paint'],
]);

const rule = (
    type: GuardRule['type'],
    option: string,
    target: string | null,
    trim: string | null = null,
    id?: string,
): GuardRule => ({ type, option, target, trim, ...(id && { id }) });

const kinds = (stored: GuardRule[], candidate: GuardRule) =>
    ruleIssues(stored, candidate, CATEGORY).map((i) => i.kind);

// Q-DI-08 / INV-04
describe('ruleIssues: shape', () => {
    it('accepts a plain default rule without a target', () => {
        expect(kinds([], rule('default', 'a', null))).toEqual([]);
    });

    it.each(['requires', 'excludes', 'includes', 'default'] as const)(
        'rejects a %s rule that targets its own option',
        (type) => {
            expect(ruleIssues([], rule(type, 'a', 'a'), CATEGORY)).toEqual([
                { kind: 'selfReference', codes: ['a'], trim: null },
            ]);
        },
    );

    it('rejects a targeted default in the same category (S-01 ruling 1)', () => {
        expect(kinds([], rule('default', 'p1', 'p2'))).toEqual([
            'defaultSameCategory',
        ]);
        expect(kinds([], rule('default', 'a', 'b'))).toEqual([]);
    });
});

describe('ruleIssues: duplicates', () => {
    it('rejects an identical rule, including targetless and global ones', () => {
        expect(
            kinds([rule('default', 'a', null)], rule('default', 'a', null)),
        ).toEqual(['duplicate']);
        expect(
            kinds([rule('requires', 'a', 'b')], rule('requires', 'a', 'b')),
        ).toEqual(['duplicate']);
    });

    it('allows the same rule on another trim, or editing a rule into itself', () => {
        expect(
            kinds(
                [rule('requires', 'a', 'b', 't1')],
                rule('requires', 'a', 'b', 't2'),
            ),
        ).toEqual([]);
        expect(
            kinds(
                [rule('requires', 'a', 'b', null, 'r1')],
                rule('requires', 'a', 'b', null, 'r1'),
            ),
        ).toEqual([]);
    });
});

describe('ruleIssues: cycles', () => {
    it('rejects a two-node requires cycle with its path', () => {
        expect(
            ruleIssues(
                [rule('requires', 'b', 'a')],
                rule('requires', 'a', 'b'),
                CATEGORY,
            ),
        ).toEqual([
            { kind: 'requiresCycle', codes: ['a', 'b', 'a'], trim: null },
        ]);
    });

    it('finds a long cycle through a diamond', () => {
        const stored = [
            rule('requires', 'b', 'c'),
            rule('requires', 'b', 'd'),
            rule('requires', 'd', 'e'),
            rule('requires', 'e', 'a'),
        ];
        const [issue] = ruleIssues(
            stored,
            rule('requires', 'a', 'b'),
            CATEGORY,
        );
        expect(issue.kind).toBe('requiresCycle');
        expect(issue.codes).toEqual(['a', 'b', 'd', 'e', 'a']);
    });

    it('accepts a diamond without a cycle', () => {
        const stored = [rule('requires', 'a', 'c'), rule('requires', 'b', 'c')];
        expect(kinds(stored, rule('requires', 'a', 'b'))).toEqual([]);
    });

    it('rejects an includes cycle (D2) but not one mixing rule types', () => {
        expect(
            kinds([rule('includes', 'b', 'a')], rule('includes', 'a', 'b')),
        ).toEqual(['includesCycle']);
        expect(
            kinds([rule('includes', 'b', 'a')], rule('requires', 'a', 'b')),
        ).toEqual([]);
    });

    it('never treats excludes or default edges as cycles', () => {
        expect(
            kinds([rule('excludes', 'b', 'a')], rule('excludes', 'a', 'b')),
        ).toEqual([]);
        expect(
            kinds([rule('default', 'b', 'a')], rule('default', 'a', 'b')),
        ).toEqual([]);
    });
});

describe('ruleIssues: contradictions', () => {
    it.each([
        [
            'requires vs excludes, same direction',
            rule('excludes', 'a', 'b'),
            rule('requires', 'a', 'b'),
        ],
        [
            'requires vs excludes, reversed',
            rule('excludes', 'b', 'a'),
            rule('requires', 'a', 'b'),
        ],
        [
            'excludes vs requires',
            rule('requires', 'b', 'a'),
            rule('excludes', 'a', 'b'),
        ],
    ])('rejects %s on the same pair', (_, stored, candidate) => {
        expect(kinds([stored], candidate)).toEqual(['contradiction']);
    });

    it('does not count includes against excludes as a contradiction here', () => {
        expect(
            kinds([rule('excludes', 'a', 'b')], rule('includes', 'a', 'b')),
        ).toEqual([]);
    });
});

describe('ruleIssues: trim scopes and edits', () => {
    it('checks a global rule against every trim scope', () => {
        const stored = [rule('requires', 'b', 'a', 'gt-touring')];
        expect(
            ruleIssues(stored, rule('requires', 'a', 'b'), CATEGORY),
        ).toEqual([
            {
                kind: 'requiresCycle',
                codes: ['a', 'b', 'a'],
                trim: 'gt-touring',
            },
        ]);
    });

    it('ignores rules scoped to another trim', () => {
        const stored = [rule('requires', 'b', 'a', 'gt-touring')];
        expect(kinds(stored, rule('requires', 'a', 'b', 'gt-launch'))).toEqual(
            [],
        );
    });

    it('sees global rules from a trim-scoped candidate', () => {
        const stored = [rule('excludes', 'a', 'b')];
        expect(kinds(stored, rule('requires', 'a', 'b', 'gt-launch'))).toEqual([
            'contradiction',
        ]);
    });

    it('lets an edited rule replace its stored self', () => {
        const stored = [rule('requires', 'a', 'b', null, 'r1')];
        expect(kinds(stored, rule('excludes', 'a', 'b', null, 'r1'))).toEqual(
            [],
        );
        expect(kinds(stored, rule('excludes', 'a', 'b'))).toEqual([
            'contradiction',
        ]);
    });
});
