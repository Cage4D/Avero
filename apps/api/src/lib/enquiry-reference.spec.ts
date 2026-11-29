import { ENQUIRY_ID_PATTERN } from '../common/enums/enquiries.js';
import { newEnquiryReference } from './enquiry-reference.js';

describe('newEnquiryReference (E-11)', () => {
    it('is c + 24 base36 characters, the shape of a cuid', () => {
        const reference = newEnquiryReference();
        expect(reference).toMatch(/^c[0-9a-z]{24}$/);
        expect(reference).toMatch(ENQUIRY_ID_PATTERN);
    });

    it('does not repeat across 10k draws', () => {
        const seen = new Set(
            Array.from({ length: 10_000 }, () => newEnquiryReference()),
        );
        expect(seen.size).toBe(10_000);
    });
});
