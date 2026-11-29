import {
    dayAfter,
    isInPreferredDateWindow,
    parseIsoDate,
    preferredDateWindow,
    toIsoDate,
} from './enquiry-dates.js';

const at = (iso: string) => new Date(iso);
const day = (value: string) => {
    const date = parseIsoDate(value);
    if (!date) throw new Error(`bad test date ${value}`);
    return date;
};

describe('enquiry dates (E-11, E-16)', () => {
    it.each(['2027-02-30', '2027-13-01', '2027-1-01', 'tomorrow'])(
        'rejects %s as a calendar date',
        (value) => {
            expect(parseIsoDate(value)).toBeNull();
        },
    );

    it('parses a real day to UTC midnight', () => {
        expect(day('2027-03-14').toISOString()).toBe(
            '2027-03-14T00:00:00.000Z',
        );
    });

    it('defines today by the UTC date, whatever the time of day', () => {
        for (const now of ['2026-11-29T00:00:00Z', '2026-11-29T23:59:59Z']) {
            const { first, last } = preferredDateWindow(at(now));
            expect([toIsoDate(first), toIsoDate(last)]).toEqual([
                '2026-11-30',
                '2027-11-29',
            ]);
        }
    });

    it.each([
        ['2026-11-29', false],
        ['2026-11-30', true],
        ['2027-11-29', true],
        ['2027-11-30', false],
        ['2025-01-01', false],
    ])('window from 2026-11-29: %s → %p', (value, inside) => {
        expect(
            isInPreferredDateWindow(day(value), at('2026-11-29T15:00:00Z')),
        ).toBe(inside);
    });

    it('handles a leap day: one year after 2028-02-29 is 2029-03-01', () => {
        const { last } = preferredDateWindow(at('2028-02-29T10:00:00Z'));
        expect(toIsoDate(last)).toBe('2029-03-01');
    });

    it('dayAfter gives the exclusive end of an inclusive date', () => {
        expect(dayAfter(day('2026-12-31')).toISOString()).toBe(
            '2027-01-01T00:00:00.000Z',
        );
    });
});
