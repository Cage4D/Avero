import {
    articleEtag,
    catalogueEtag,
    configuratorEtag,
    journalListEtag,
    manifestEtag,
    weakEtag,
} from './etag.js';

const WEAK = /^W\/"[A-Za-z0-9_-]+"$/;
const T1 = new Date('2026-11-28T10:00:00.000Z');
const T2 = new Date('2026-11-28T10:00:00.001Z');

describe('weakEtag', () => {
    it('is always weak and quoted', () => {
        expect(weakEtag()).toMatch(WEAK);
        expect(weakEtag('a', 1, T1, null)).toMatch(WEAK);
    });

    it('is stable for the same inputs', () => {
        expect(weakEtag('a', 1, T1, null)).toBe(
            weakEtag('a', 1, new Date(T1.getTime()), null),
        );
    });

    it('changes when any input changes', () => {
        const base = weakEtag('a', 1, T1, null);
        expect(weakEtag('b', 1, T1, null)).not.toBe(base);
        expect(weakEtag('a', 2, T1, null)).not.toBe(base);
        expect(weakEtag('a', 1, T2, null)).not.toBe(base);
        expect(weakEtag('a', 1, T1, 'x')).not.toBe(base);
    });

    it('keeps types and order apart', () => {
        expect(weakEtag(1)).not.toBe(weakEtag('1'));
        expect(weakEtag(null)).not.toBe(weakEtag('null'));
        expect(weakEtag('a', 'b')).not.toBe(weakEtag('b', 'a'));
        expect(weakEtag('ab')).not.toBe(weakEtag('a', 'b'));
    });
});

describe('catalogueEtag', () => {
    const input = { rulesVersion: 3, modelUpdatedAt: T1, trimUpdatedAt: T1 };

    it('is stable and weak', () => {
        expect(catalogueEtag({ ...input })).toBe(catalogueEtag(input));
        expect(catalogueEtag(input)).toMatch(WEAK);
    });

    it('changes with each input', () => {
        const base = catalogueEtag(input);
        expect(catalogueEtag({ ...input, rulesVersion: 4 })).not.toBe(base);
        expect(catalogueEtag({ ...input, modelUpdatedAt: T2 })).not.toBe(base);
        expect(catalogueEtag({ ...input, trimUpdatedAt: T2 })).not.toBe(base);
    });

    it('accepts an empty catalogue', () => {
        expect(
            catalogueEtag({
                rulesVersion: 1,
                modelUpdatedAt: null,
                trimUpdatedAt: null,
            }),
        ).toMatch(WEAK);
    });
});

describe('configuratorEtag', () => {
    const payload = {
        model: 'gt',
        rulesVersion: 3,
        categories: [{ code: 'paint', options: [{ name: 'Obsidian Black' }] }],
    };

    it('is stable and weak for the same payload', () => {
        expect(configuratorEtag(structuredClone(payload))).toBe(
            configuratorEtag(payload),
        );
        expect(configuratorEtag(payload)).toMatch(WEAK);
    });

    it('changes with the rules version', () => {
        expect(configuratorEtag({ ...payload, rulesVersion: 4 })).not.toBe(
            configuratorEtag(payload),
        );
    });

    it('changes on a display-only edit that keeps the version', () => {
        expect(
            configuratorEtag({
                ...payload,
                categories: [
                    { code: 'paint', options: [{ name: 'Obsidian Night' }] },
                ],
            }),
        ).not.toBe(configuratorEtag(payload));
    });
});

describe('manifestEtag', () => {
    it('changes with model and live version', () => {
        const base = manifestEtag({ model: 'gt', version: '2027.01.3' });
        expect(manifestEtag({ model: 'gt', version: '2027.01.3' })).toBe(base);
        expect(manifestEtag({ model: 'gt', version: '2027.01.4' })).not.toBe(
            base,
        );
        expect(manifestEtag({ model: 'rs', version: '2027.01.3' })).not.toBe(
            base,
        );
    });
});

describe('journalListEtag', () => {
    const items = [
        { id: 'a', updatedAt: T1 },
        { id: 'b', updatedAt: T1 },
    ];

    it('ignores query key order and absent values', () => {
        expect(
            journalListEtag({
                items,
                query: { category: 'design', limit: 20, cursor: undefined },
            }),
        ).toBe(
            journalListEtag({
                items,
                query: { limit: 20, category: 'design' },
            }),
        );
    });

    it('changes with the query', () => {
        const base = journalListEtag({ items, query: { category: 'design' } });
        expect(
            journalListEtag({ items, query: { category: 'engineering' } }),
        ).not.toBe(base);
        expect(journalListEtag({ items, query: {} })).not.toBe(base);
        expect(
            journalListEtag({ items, query: { category: 'design', limit: 5 } }),
        ).not.toBe(base);
    });

    it('changes with page contents and order', () => {
        const base = journalListEtag({ items, query: {} });
        expect(
            journalListEtag({
                items: [items[0], { id: 'b', updatedAt: T2 }],
                query: {},
            }),
        ).not.toBe(base);
        expect(
            journalListEtag({ items: [items[1], items[0]], query: {} }),
        ).not.toBe(base);
        expect(journalListEtag({ items: [], query: {} })).not.toBe(base);
    });
});

describe('articleEtag', () => {
    it('changes with id and last edit', () => {
        const base = articleEtag({ id: 'a', updatedAt: T1 });
        expect(articleEtag({ id: 'a', updatedAt: T1 })).toBe(base);
        expect(articleEtag({ id: 'b', updatedAt: T1 })).not.toBe(base);
        expect(articleEtag({ id: 'a', updatedAt: T2 })).not.toBe(base);
    });
});
