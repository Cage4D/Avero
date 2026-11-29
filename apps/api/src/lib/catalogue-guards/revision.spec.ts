import {
    CATALOGUE_RESOURCES,
    CATALOGUE_VERSION_BUMPS,
    REVISION_SUMMARY_MAX_LENGTH,
} from '../../common/enums/catalogue-admin.js';
import { bumpsVersion, changedFields, revisionSummary } from './revision.js';

describe('changedFields', () => {
    it('lists only fields whose value changed, sorted', () => {
        expect(
            changedFields(
                { name: 'GT', basePrice: 1, sortOrder: 2 },
                { sortOrder: 3, name: 'GT', basePrice: 5 },
            ),
        ).toEqual([
            { field: 'basePrice', from: 1, to: 5 },
            { field: 'sortOrder', from: 2, to: 3 },
        ]);
    });

    it('compares dates and JSON by value and skips unsent fields', () => {
        const at = new Date('2027-01-01T00:00:00.000Z');
        expect(
            changedFields(
                { at, specs: { a: 1 }, name: 'x' },
                { at: new Date(at), specs: { a: 1 }, name: undefined },
            ),
        ).toEqual([]);
        expect(changedFields({ specs: { a: 1 } }, { specs: { a: 2 } })).toEqual(
            [{ field: 'specs', from: '{"a":1}', to: '{"a":2}' }],
        );
    });

    it('treats a field missing from before as null', () => {
        expect(changedFields({}, { tagline: 'x' })).toEqual([
            { field: 'tagline', from: null, to: 'x' },
        ]);
    });
});

// Phase 4 §9 "Version bump on", pinned row by row.
describe('bumpsVersion', () => {
    const change = (field: string) => [{ field, from: 1, to: 2 }];

    it.each([
        ['models', 'status', true],
        ['models', 'name', false],
        ['models', 'sortOrder', false],
        ['trims', 'basePrice', true],
        ['trims', 'specs', false],
        ['categories', 'selection', true],
        ['categories', 'required', true],
        ['categories', 'sortOrder', true],
        ['categories', 'name', false],
        ['options', 'isDefault', true],
        ['options', 'categoryCode', true],
        ['options', 'sortOrder', true],
        ['options', 'swatchHex', false],
        ['trimOptions', 'price', true],
        ['rules', 'message', true],
    ] as const)('%s update of %s bumps: %s', (resource, field, expected) => {
        expect(bumpsVersion(resource, 'updated', change(field))).toBe(expected);
    });

    it.each(CATALOGUE_RESOURCES)(
        '%s create and delete follow the table',
        (resource) => {
            expect(bumpsVersion(resource, 'created', [])).toBe(
                CATALOGUE_VERSION_BUMPS[resource].create,
            );
            expect(bumpsVersion(resource, 'deleted', [])).toBe(
                CATALOGUE_VERSION_BUMPS[resource].delete,
            );
        },
    );

    it('never bumps an update that changed nothing', () => {
        expect(bumpsVersion('rules', 'updated', [])).toBe(false);
    });
});

describe('revisionSummary', () => {
    it('names the resource, operation and record', () => {
        expect(revisionSummary('trims', 'created', 'gt-touring')).toBe(
            'trims created gt-touring',
        );
    });

    it('lists only version-relevant changes on an update', () => {
        expect(
            revisionSummary('trims', 'updated', 'gt-launch-edition', [
                { field: 'basePrice', from: 9850000, to: 9900000 },
                { field: 'name', from: 'A', to: 'B' },
            ]),
        ).toBe('trims updated gt-launch-edition: basePrice 9850000 → 9900000');
    });

    it('lists every change where every write bumps, showing null as ∅', () => {
        expect(
            revisionSummary('rules', 'updated', 'requires a → b', [
                { field: 'trimCode', from: null, to: 'gt' },
            ]),
        ).toBe('rules updated requires a → b: trimCode ∅ → gt');
    });

    it('caps the summary length', () => {
        const summary = revisionSummary('rules', 'created', 'x'.repeat(600));
        expect(summary).toHaveLength(REVISION_SUMMARY_MAX_LENGTH);
        expect(summary.endsWith('…')).toBe(true);
    });
});
