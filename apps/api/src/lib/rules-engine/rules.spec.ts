import {
    displacedByIncludeMessage,
    missingRequiredMessage,
} from '../../common/enums/rules-engine.js';
import { validateSelection } from './index.js';
import {
    rule,
    ruleMessage,
    testSnapshot,
    withRequiredCategory,
} from './snapshot.fixture.js';
import type { SnapshotRule } from './types.js';

const run = (rules: SnapshotRule[], selected: string[]) =>
    validateSelection(testSnapshot(rules), selected);

describe('each rule type alone (Q-RE-02)', () => {
    it('requires: a missing target is a conflict that adds it', () => {
        const result = run([rule('requires', 'm1', 'm2')], ['m1']);

        expect(result.valid).toBe(false);
        expect(result.conflicts).toEqual([
            {
                type: 'requires',
                option: 'm1',
                needs: 'm2',
                message: ruleMessage('requires', 'm1', 'm2'),
                fix: { add: ['m2'], remove: [] },
                fixPrice: 2_000,
            },
        ]);
        expect(run([rule('requires', 'm1', 'm2')], ['m1', 'm2']).valid).toBe(
            true,
        );
    });

    it('excludes: both ends present is a conflict that drops the target', () => {
        const [conflict] = run(
            [rule('excludes', 'm1', 'm2')],
            ['m1', 'm2'],
        ).conflicts;

        expect(conflict).toMatchObject({
            type: 'excludes',
            option: 'm1',
            conflictsWith: 'm2',
            fix: { add: [], remove: ['m2'] },
        });
    });

    it('includes: the target is included, not selected', () => {
        const result = run([rule('includes', 'm1', 'm2')], ['m1']);

        expect(result.selected).toEqual(['a1', 'm1']);
        expect(result.included).toEqual(['m2']);
    });

    it('default without a target marks its option as a default', () => {
        expect(run([rule('default', 'b2', null)], []).selected).toEqual([
            'a1',
            'b2',
        ]);
    });

    it('default with a target applies only while its option is chosen (ruling 1)', () => {
        const rules = [rule('default', 'a2', 'b1')];

        expect(run(rules, ['a2']).selected).toEqual(['a2', 'b1']);
        expect(run(rules, ['a3']).selected).toEqual(['a3']);
    });

    it('single: one option per single category, multi keeps several', () => {
        expect(run([], ['a2', 'b1', 'b2', 'm1', 'm3']).selected).toEqual([
            'a2',
            'b2',
            'm1',
            'm3',
        ]);
    });
});

describe('selection and defaults', () => {
    it('a later single-select choice replaces the earlier one (Q-RE-03)', () => {
        expect(run([], ['a3', 'a2']).selected).toEqual(['a2']);
        expect(run([], ['a2', 'a3']).selected).toEqual(['a3']);
    });

    it('ignores a repeated multi-select code', () => {
        expect(run([], ['m1', 'm1']).selected).toEqual(['a1', 'm1']);
    });

    it('defaults fill only empty categories, never override a choice (Q-RE-04)', () => {
        expect(run([], []).selected).toEqual(['a1']);
        expect(run([], ['a3']).selected).toEqual(['a3']);
    });

    it('a single category takes only its first default by sortOrder', () => {
        expect(
            run([rule('default', 'b2', null), rule('default', 'b1', null)], [])
                .selected,
        ).toEqual(['a1', 'b1']);
    });

    it('a multi category takes every default', () => {
        expect(
            run([rule('default', 'm3', null), rule('default', 'm1', null)], [])
                .selected,
        ).toEqual(['a1', 'm1', 'm3']);
    });
});

describe('includes', () => {
    it('follows includes transitively (Q-RE-05)', () => {
        const rules = [
            rule('includes', 'm1', 'm2'),
            rule('includes', 'm2', 'm3'),
        ];

        expect(run(rules, ['m1']).included).toEqual(['m2', 'm3']);
    });

    it('terminates on an includes cycle (Q-RE-06)', () => {
        const rules = [
            rule('includes', 'm1', 'm2'),
            rule('includes', 'm2', 'm1'),
        ];
        const result = run(rules, ['m1']);

        expect(result.included).toEqual(['m1', 'm2']);
        expect(result.selected).toEqual(['a1']);
    });

    it('displacing a visitor choice is an excludes conflict that removes it (Q-RE-07)', () => {
        const result = run([rule('includes', 'm1', 'a3')], ['a2', 'm1']);

        expect(result.selected).toEqual(['a2', 'm1']);
        expect(result.included).toEqual(['a3']);
        expect(result.conflicts).toEqual([
            {
                type: 'excludes',
                option: 'a3',
                conflictsWith: 'a2',
                message: displacedByIncludeMessage('a3', 'a2'),
                fix: { add: [], remove: ['a2'] },
                fixPrice: -100,
            },
        ]);
    });

    it('displacing a default drops it silently (ruling 2)', () => {
        const result = run([rule('includes', 'm1', 'a3')], ['m1']);

        expect(result).toMatchObject({
            valid: true,
            selected: ['m1'],
            included: ['a3'],
        });
    });

    it('two includes in one single category report a conflict (ruling 4)', () => {
        const rules = [
            rule('includes', 'm1', 'a3'),
            rule('includes', 'm1', 'a2'),
        ];

        expect(run(rules, ['m1']).conflicts).toEqual([
            expect.objectContaining({
                type: 'excludes',
                option: 'a2',
                conflictsWith: 'a3',
                message: displacedByIncludeMessage('a2', 'a3'),
                fix: { add: [], remove: ['a3'] },
            }),
        ]);
    });
});

describe('requires and excludes', () => {
    it('an included option satisfies a requires (Q-RE-08)', () => {
        const rules = [
            rule('includes', 'm1', 'm2'),
            rule('requires', 'm3', 'm2'),
        ];

        expect(run(rules, ['m1', 'm3']).valid).toBe(true);
    });

    it('detects excludes whichever end comes first (Q-RE-09)', () => {
        const forward = run([rule('excludes', 'm1', 'm2')], ['m2', 'm1']);
        const reverse = run([rule('excludes', 'm2', 'm1')], ['m1', 'm2']);

        expect(forward.conflicts).toEqual([
            expect.objectContaining({ option: 'm1', conflictsWith: 'm2' }),
        ]);
        expect(reverse.conflicts).toEqual([
            expect.objectContaining({ option: 'm2', conflictsWith: 'm1' }),
        ]);
    });

    it('collapses mirrored excludes rules into one conflict (ruling 6)', () => {
        const rules = [
            rule('excludes', 'm2', 'm1'),
            rule('excludes', 'm1', 'm2'),
        ];

        expect(run(rules, ['m1', 'm2']).conflicts).toEqual([
            expect.objectContaining({ option: 'm1', conflictsWith: 'm2' }),
        ]);
    });

    it('excludes between included and selected removes the selected one (Q-RE-10)', () => {
        const includes = rule('includes', 'm1', 'm2');

        expect(
            run([includes, rule('excludes', 'm3', 'm2')], ['m1', 'm3'])
                .conflicts[0].fix,
        ).toEqual({ add: [], remove: ['m3'] });
        expect(
            run([includes, rule('excludes', 'm2', 'm3')], ['m1', 'm3'])
                .conflicts[0].fix,
        ).toEqual({ add: [], remove: ['m3'] });
    });

    it('excludes between two included options removes the rule option (ruling 4)', () => {
        const rules = [
            rule('includes', 'm1', 'm2'),
            rule('includes', 'm1', 'm3'),
            rule('excludes', 'm2', 'm3'),
        ];

        expect(run(rules, ['m1']).conflicts[0].fix).toEqual({
            add: [],
            remove: ['m2'],
        });
    });
});

describe('required categories', () => {
    it('reports a required category with no default (Q-RE-11)', () => {
        const result = validateSelection(withRequiredCategory(), []);

        expect(result.conflicts).toEqual([
            {
                type: 'missing_required',
                option: 'r',
                message: missingRequiredMessage('r'),
                fix: { add: ['r1'], remove: [] },
                fixPrice: 5,
            },
        ]);
    });

    it('suggests nothing to add when the category offers no option', () => {
        const base = testSnapshot();
        const snapshot = testSnapshot([], {
            categories: [
                ...base.categories,
                {
                    code: 'empty',
                    selection: 'single',
                    required: true,
                    sortOrder: 9,
                },
            ],
        });

        expect(validateSelection(snapshot, []).conflicts[0]).toMatchObject({
            option: 'empty',
            fix: { add: [], remove: [] },
            fixPrice: 0,
        });
    });
});

describe('several conflicts at once (Q-RE-12)', () => {
    it('reports all of them, by type, then option, then the other code', () => {
        const snapshot = withRequiredCategory([
            rule('requires', 'm2', 'b2'),
            rule('requires', 'm2', 'b1'),
            rule('excludes', 'm3', 'm1'),
            rule('requires', 'm1', 'm2'),
        ]);
        const conflicts = validateSelection(snapshot, ['m3', 'm1']).conflicts;

        expect(conflicts.map((c) => [c.type, c.option])).toEqual([
            ['excludes', 'm3'],
            ['missing_required', 'r'],
            ['requires', 'm1'],
        ]);

        const excludesTie = run(
            [rule('excludes', 'm1', 'm3'), rule('excludes', 'm1', 'm2')],
            ['m1', 'm2', 'm3'],
        ).conflicts;
        expect(
            excludesTie.map((c) => c.type === 'excludes' && c.conflictsWith),
        ).toEqual(['m2', 'm3']);

        const tied = validateSelection(snapshot, ['m2', 'r1']).conflicts;
        expect(tied).toEqual([
            expect.objectContaining({ option: 'm2', needs: 'b1' }),
            expect.objectContaining({ option: 'm2', needs: 'b2' }),
        ]);
    });
});
