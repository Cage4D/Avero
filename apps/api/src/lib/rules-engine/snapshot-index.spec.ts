import { CorruptSnapshotError, validateSelection } from './index.js';
import { option, rule, testSnapshot } from './snapshot.fixture.js';
import type { RulesSnapshot } from './types.js';

const rejects = (snapshot: RulesSnapshot, selected: string[] = []) =>
    expect(() => validateSelection(snapshot, selected)).toThrow(
        CorruptSnapshotError,
    );

// S-01 error mapping and ruling 9: a snapshot S-03 could never build throws.
describe('corrupt snapshots', () => {
    it('rejects an option in an unknown category', () => {
        rejects(testSnapshot([], { options: [option('x1', 'nope', 0, 1)] }));
    });

    it('rejects a rule whose option is not offered', () => {
        rejects(testSnapshot([rule('requires', 'ghost', 'm1')]));
    });

    it('rejects a rule whose target is not offered', () => {
        rejects(testSnapshot([rule('includes', 'm1', 'ghost')]));
    });

    it('rejects a target-less rule of any type but default', () => {
        rejects(testSnapshot([rule('excludes', 'm1', null)]));
    });

    it('rejects a selected code the trim does not offer', () => {
        rejects(testSnapshot(), ['ghost']);
    });

    it('rejects a price that is not integer cents', () => {
        rejects(testSnapshot([], { options: [option('a1', 'a', 9.99, 1)] }));
        rejects(testSnapshot([], { options: [option('a1', 'a', -1, 1)] }));
        rejects(
            testSnapshot([], { trim: { code: 'test-trim', basePrice: 0.5 } }),
        );
    });
});
