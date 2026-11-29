import { AssetWarningCode } from '../common/enums/assets.js';
import { parseAssetWarnings } from './asset-warnings.js';

describe('parseAssetWarnings', () => {
    it('types stored warnings', () => {
        const stored = [
            {
                code: AssetWarningCode.SIZE_BUDGET,
                tier: 'desktop',
                bytes: 15_400_000,
                budget: 15_000_000,
            },
            { code: AssetWarningCode.TIER_VARIANT_MISMATCH },
        ];
        expect(parseAssetWarnings(stored)).toEqual(stored);
        expect(parseAssetWarnings([])).toEqual([]);
    });

    it.each([
        ['a non-array', {}],
        ['an unknown code', [{ code: 'NOPE' }]],
        [
            'an unknown tier',
            [{ code: AssetWarningCode.SIZE_BUDGET, tier: 'tv' }],
        ],
        [
            'a negative size',
            [{ code: AssetWarningCode.SIZE_BUDGET, bytes: -1 }],
        ],
    ])('rejects %s', (_, json) => {
        expect(() => parseAssetWarnings(json)).toThrow();
    });
});
