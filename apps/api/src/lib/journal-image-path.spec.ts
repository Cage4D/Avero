import { journalImagePath } from './journal-image-path.js';

describe('journalImagePath (I-04)', () => {
    it('uses the UTC year and month and the format extension', () => {
        expect(
            journalImagePath(
                new Date('2027-03-31T23:30:00-02:00'),
                'abc123',
                'jpeg',
            ),
        ).toBe('journal/2027/04/abc123/original.jpg');
        expect(
            journalImagePath(new Date('2027-11-02T00:00:00Z'), 'f00d', 'avif'),
        ).toBe('journal/2027/11/f00d/original.avif');
    });
});
