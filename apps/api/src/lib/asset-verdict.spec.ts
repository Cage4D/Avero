import { AssetWarningCode } from '../common/enums/assets.js';
import { assetVerdict } from './asset-verdict.js';

const EXPECTED = ['paint-black', 'paint-red', 'wheel-20'];
const SMALL = { desktop: 10_000_000, mobile: 4_000_000 };

describe('assetVerdict (S-16 steps 4–8, I-14, OD-05)', () => {
    it('verifies when both tiers carry every expected code', () => {
        expect(
            assetVerdict({
                expected: EXPECTED,
                variants: {
                    desktop: EXPECTED,
                    mobile: [...EXPECTED].reverse(),
                },
                bytes: SMALL,
            }),
        ).toEqual({
            verified: true,
            variants: EXPECTED,
            missingCodes: [],
            extraVariants: [],
            warnings: [],
        });
    });

    it('rejects with missingCodes when a code is in neither GLB', () => {
        const verdict = assetVerdict({
            expected: EXPECTED,
            variants: { desktop: ['paint-black'], mobile: ['paint-black'] },
            bytes: SMALL,
        });
        expect(verdict.verified).toBe(false);
        expect(verdict.missingCodes).toEqual(['paint-red', 'wheel-20']);
    });

    it('rejects a code only one tier carries, and warns of the mismatch', () => {
        const verdict = assetVerdict({
            expected: EXPECTED,
            variants: {
                desktop: EXPECTED,
                mobile: ['paint-black', 'paint-red'],
            },
            bytes: SMALL,
        });
        expect(verdict).toMatchObject({
            verified: false,
            variants: ['paint-black', 'paint-red'],
            missingCodes: ['wheel-20'],
            warnings: [{ code: AssetWarningCode.TIER_VARIANT_MISMATCH }],
        });
    });

    it('only warns when the tiers differ in an extra variant', () => {
        const verdict = assetVerdict({
            expected: EXPECTED,
            variants: {
                desktop: [...EXPECTED, 'paint-test'],
                mobile: EXPECTED,
            },
            bytes: SMALL,
        });
        expect(verdict).toMatchObject({
            verified: true,
            extraVariants: ['paint-test'],
            warnings: [{ code: AssetWarningCode.TIER_VARIANT_MISMATCH }],
        });
    });

    it('reports extra variants on both tiers without a warning', () => {
        const verdict = assetVerdict({
            expected: EXPECTED,
            variants: {
                desktop: [...EXPECTED, 'pkg-carbon'],
                mobile: [...EXPECTED, 'pkg-carbon'],
            },
            bytes: SMALL,
        });
        expect(verdict).toMatchObject({
            verified: true,
            extraVariants: ['pkg-carbon'],
            warnings: [],
        });
    });

    it('warns of GLBs over the BR-34 budgets (15 MB desktop, 6 MB mobile)', () => {
        const verdict = assetVerdict({
            expected: [],
            variants: { desktop: [], mobile: [] },
            bytes: { desktop: 15_400_000, mobile: 6_000_000 },
        });
        expect(verdict.warnings).toEqual([
            {
                code: AssetWarningCode.SIZE_BUDGET,
                tier: 'desktop',
                bytes: 15_400_000,
                budget: 15_000_000,
            },
        ]);
    });
});
