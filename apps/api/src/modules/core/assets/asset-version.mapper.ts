import { parseAssetWarnings } from '../../../lib/asset-warnings.js';
import type {
    AdminAssetVersionDto,
    AdminAssetVersionRow,
} from './dto/index.js';

/** D-11 + D-12 row → the E-34 response shape (E-35 items, E-36 response). */
export const toAdminAssetVersion = (
    row: AdminAssetVersionRow,
): AdminAssetVersionDto => ({
    id: row.id,
    model: row.model.code,
    version: row.version,
    status: row.status,
    isLive: row.isLive,
    variants: row.variants,
    missingCodes: row.missingCodes,
    extraVariants: row.extraVariants,
    warnings: parseAssetWarnings(row.warnings),
    files: row.files,
});
