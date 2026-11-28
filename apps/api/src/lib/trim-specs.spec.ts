import { ZodError } from 'zod';
import { parseTrimSpecs } from './trim-specs.js';

const valid = {
    powerKw: 485,
    torqueNm: 800,
    zeroTo100S: 3.4,
    topSpeedKmh: 315,
    weightKg: 1790,
    extras: { drivetrain: 'All-wheel drive', lengthMm: 4820 },
};

describe('parseTrimSpecs', () => {
    it('returns a valid spec sheet unchanged', () => {
        expect(parseTrimSpecs(valid)).toEqual(valid);
    });

    it('accepts an empty extras map', () => {
        expect(parseTrimSpecs({ ...valid, extras: {} }).extras).toEqual({});
    });

    it.each([
        ['a missing field', { ...valid, powerKw: undefined }],
        ['a negative number', { ...valid, weightKg: -1 }],
        ['a fractional integer field', { ...valid, topSpeedKmh: 315.5 }],
        ['an unknown top-level field', { ...valid, rangeKm: 500 }],
        ['a nested object in extras', { ...valid, extras: { dims: {} } }],
        ['a non-object', 'specs'],
    ])('rejects %s', (_label, input) => {
        expect(() => parseTrimSpecs(input)).toThrow(ZodError);
    });
});
