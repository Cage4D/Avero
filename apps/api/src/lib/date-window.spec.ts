import {
    dateOnly,
    daysBetween,
    resolveWindow,
    utcDate,
} from './date-window.js';

const NOW = new Date('2027-03-01T15:30:00.000Z');

describe('date windows', () => {
    it('reads and writes YYYY-MM-DD as UTC midnight', () => {
        expect(utcDate('2027-02-01').toISOString()).toBe(
            '2027-02-01T00:00:00.000Z',
        );
        expect(dateOnly(utcDate('2027-02-01'))).toBe('2027-02-01');
    });

    it('defaults to the last 30 UTC days including today, as [from, to)', () => {
        const window = resolveWindow({}, NOW, 30);
        expect(dateOnly(window.from)).toBe('2027-01-31');
        expect(dateOnly(window.to)).toBe('2027-03-02');
        expect(daysBetween(window)).toBe(30);
    });

    it('fills a missing end from the one given', () => {
        expect(resolveWindow({ from: utcDate('2027-02-10') }, NOW, 30)).toEqual(
            { from: utcDate('2027-02-10'), to: utcDate('2027-03-02') },
        );
        expect(resolveWindow({ to: utcDate('2027-02-10') }, NOW, 30)).toEqual({
            from: utcDate('2027-01-11'),
            to: utcDate('2027-02-10'),
        });
    });

    it('keeps both ends when both are given', () => {
        const input = {
            from: utcDate('2026-01-01'),
            to: utcDate('2026-02-01'),
        };
        expect(resolveWindow(input, NOW, 30)).toEqual(input);
    });
});
