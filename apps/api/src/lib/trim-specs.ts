import { z } from 'zod';

/** A trim's spec sheet (D-02). Stored as JSON; validated on write and on read. */
export const trimSpecsSchema = z.strictObject({
    powerKw: z.number().int().positive(),
    torqueNm: z.number().int().positive(),
    zeroTo100S: z.number().positive(),
    topSpeedKmh: z.number().int().positive(),
    weightKg: z.number().int().positive(),
    extras: z.record(z.string(), z.union([z.string(), z.number()])),
});

export type TrimSpecs = z.infer<typeof trimSpecsSchema>;

/** Throws a `ZodError` when the value is not a valid spec sheet. */
export const parseTrimSpecs = (value: unknown): TrimSpecs =>
    trimSpecsSchema.parse(value);
