import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { Prisma } from '../../../../../generated/prisma/client.js';
import { CreateEnquiryDto } from './create-enquiry.dto.js';

/** A well-formed address of exactly `total` characters (local part 64, labels ≤ 63). */
const emailOf = (total: number) => {
    const head = `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.`;
    return `${head}${'d'.repeat(total - head.length - 4)}.com`;
};

const base = {
    type: 'general',
    name: '  Ana Silva  ',
    email: '  Ana.Silva@Example.COM ',
    message: 'Hello',
    consent: true,
};

const parse = (body: object) => {
    const dto = plainToInstance(CreateEnquiryDto, body);
    return { dto, errors: validateSync(dto) };
};

describe('CreateEnquiryDto (E-11)', () => {
    it('Q-IV-07: trims and lower-cases the email, and trims the name', () => {
        const { dto, errors } = parse(base);
        expect(errors).toEqual([]);
        expect(dto.email).toBe('ana.silva@example.com');
        expect(dto.name).toBe('Ana Silva');
    });

    it('accepts a well-formed 254-character email, the limit', () => {
        expect(parse({ ...base, email: emailOf(254) }).errors).toEqual([]);
    });

    it.each([
        ['a blank name', { name: '   ' }],
        ['a 121-character name', { name: 'a'.repeat(121) }],
        ['a bad email', { email: 'not-an-email' }],
        ['a 255-character email', { email: emailOf(255) }],
        ['letters in the phone', { phone: '+351 abc' }],
        ['a 33-character phone', { phone: '1'.repeat(33) }],
        ['a blank message', { message: '   ' }],
        ['a 4001-character message', { message: 'a'.repeat(4001) }],
        ['an impossible date', { preferredDate: '2027-02-30' }],
        ['a date-time', { preferredDate: '2027-03-14T10:00:00Z' }],
        ['an unknown showroom', { showroom: 'paris' }],
        ['consent as a string', { consent: 'true' }],
        ['an unknown type', { type: 'quote' }],
    ])('rejects %s', (_, extra) => {
        expect(parse({ ...base, ...extra }).errors).not.toEqual([]);
    });
});

describe('Enquiry schema (Q-PV-01, BR-25)', () => {
    it('stores exactly the Phase 3 §9 fields: no IP or user agent', () => {
        expect(Object.values(Prisma.EnquiryScalarFieldEnum).sort()).toEqual(
            [
                'id',
                'type',
                'name',
                'email',
                'phone',
                'message',
                'buildId',
                'preferredDate',
                'showroom',
                'consent',
                'consentAt',
                'status',
                'createdAt',
                'updatedAt',
            ].sort(),
        );
    });
});
