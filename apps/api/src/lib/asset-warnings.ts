import { z } from 'zod';
import { ASSET_TIERS, AssetWarningCode } from '../common/enums/assets.js';

const assetWarning = z.object({
    code: z.enum(AssetWarningCode),
    tier: z.enum(ASSET_TIERS).optional(),
    bytes: z.number().int().nonnegative().optional(),
    budget: z.number().int().nonnegative().optional(),
});

export type AssetWarning = z.infer<typeof assetWarning>;

/**
 * D-11 `warnings` is a JSON column; this types it on the way out. Rows are
 * written only by E-34, so a failure here means corrupt data (INTERNAL_ERROR).
 */
export const parseAssetWarnings = (json: unknown): AssetWarning[] =>
    z.array(assetWarning).parse(json);
