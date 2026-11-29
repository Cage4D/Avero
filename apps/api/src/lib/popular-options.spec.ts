import { shareOf, summarisePopularOptions } from './popular-options.js';

describe('shareOf', () => {
    it('rounds count / total to 3 decimals, and is 0 with no builds', () => {
        expect(shareOf(168, 412)).toBe(0.408);
        expect(shareOf(1, 3)).toBe(0.333);
        expect(shareOf(2, 3)).toBe(0.667);
        expect(shareOf(5, 5)).toBe(1);
        expect(shareOf(0, 0)).toBe(0);
    });
});

describe('summarisePopularOptions (S-21)', () => {
    const row = (category: string, code: string, count: number) => ({
        total: 10,
        category,
        code,
        name: code.toUpperCase(),
        count,
    });

    it('groups rows per requested category, in request order, keeping rank order', () => {
        const summary = summarisePopularOptions(
            [
                row('paint', 'paint-a', 6),
                row('paint', 'paint-b', 4),
                row('wheels', 'wheel-a', 10),
            ],
            ['wheels', 'paint', 'interior'],
        );
        expect(summary).toEqual({
            totalBuilds: 10,
            categories: [
                {
                    category: 'wheels',
                    options: [
                        {
                            code: 'wheel-a',
                            name: 'WHEEL-A',
                            count: 10,
                            share: 1,
                        },
                    ],
                },
                {
                    category: 'paint',
                    options: [
                        {
                            code: 'paint-a',
                            name: 'PAINT-A',
                            count: 6,
                            share: 0.6,
                        },
                        {
                            code: 'paint-b',
                            name: 'PAINT-B',
                            count: 4,
                            share: 0.4,
                        },
                    ],
                },
                { category: 'interior', options: [] },
            ],
        });
    });

    it('reads the total from the single empty row of a window with no picks', () => {
        const empty = {
            total: 7,
            category: null,
            code: null,
            name: null,
            count: null,
        };
        expect(summarisePopularOptions([empty], ['paint'])).toEqual({
            totalBuilds: 7,
            categories: [{ category: 'paint', options: [] }],
        });
    });

    it.each([
        [
            'a bigint-like string total',
            [{ ...row('paint', 'p', 1), total: '10' }],
        ],
        ['a negative count', [row('paint', 'p', -1)]],
        ['a missing column', [{ total: 1 }]],
    ])('rejects %s', (_, rows) => {
        expect(() => summarisePopularOptions(rows, ['paint'])).toThrow();
    });
});
