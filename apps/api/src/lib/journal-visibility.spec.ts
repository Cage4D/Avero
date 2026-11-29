import { isVisible } from './journal-visibility.js';

const NOW = new Date('2027-03-01T08:00:00.000Z');
const BEFORE = new Date('2027-03-01T07:59:59.999Z');
const AFTER = new Date('2027-03-01T08:00:00.001Z');

// Q-RE-24: the four cases of the BR-28 predicate.
describe('journal visibility (Q-RE-24)', () => {
    it('never shows a draft, whatever its date', () => {
        expect(isVisible({ status: 'draft', publishedAt: null }, NOW)).toBe(
            false,
        );
        expect(isVisible({ status: 'draft', publishedAt: BEFORE }, NOW)).toBe(
            false,
        );
    });

    it('hides a scheduled article until publishedAt', () => {
        expect(
            isVisible({ status: 'scheduled', publishedAt: AFTER }, NOW),
        ).toBe(false);
    });

    it('shows a scheduled article from publishedAt on, before the job runs', () => {
        expect(isVisible({ status: 'scheduled', publishedAt: NOW }, NOW)).toBe(
            true,
        );
        expect(
            isVisible({ status: 'scheduled', publishedAt: BEFORE }, NOW),
        ).toBe(true);
    });

    it('treats a scheduled article without a date as hidden', () => {
        expect(isVisible({ status: 'scheduled', publishedAt: null }, NOW)).toBe(
            false,
        );
    });

    it('always shows a published article', () => {
        expect(
            isVisible({ status: 'published', publishedAt: BEFORE }, NOW),
        ).toBe(true);
        expect(
            isVisible({ status: 'published', publishedAt: AFTER }, NOW),
        ).toBe(true);
    });

    it('hides a published article without a date (the lifecycle never stores one)', () => {
        expect(isVisible({ status: 'published', publishedAt: null }, NOW)).toBe(
            false,
        );
    });
});
