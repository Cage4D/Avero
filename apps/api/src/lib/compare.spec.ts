import { byKeys } from './compare.js';

interface Row {
    group: number;
    code: string;
}

describe('byKeys', () => {
    const compare = byKeys<Row>(
        (r) => r.group,
        (r) => r.code,
    );

    it('orders by the first key, then the next on a tie', () => {
        const rows: Row[] = [
            { group: 2, code: 'a' },
            { group: 1, code: 'b' },
            { group: 1, code: 'a' },
        ];
        expect(rows.sort(compare)).toEqual([
            { group: 1, code: 'a' },
            { group: 1, code: 'b' },
            { group: 2, code: 'a' },
        ]);
    });

    it('returns 0 when every key is equal', () => {
        expect(compare({ group: 1, code: 'a' }, { group: 1, code: 'a' })).toBe(
            0,
        );
    });

    it('returns 0 with no keys', () => {
        expect(
            byKeys<Row>()({ group: 1, code: 'a' }, { group: 2, code: 'b' }),
        ).toBe(0);
    });
});
