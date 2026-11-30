import type { Logger } from '@nestjs/common';
import {
    ASSET_REJECTED_EVENT,
    ASSET_REJECTED_LOG_CODES,
} from '../../../common/enums/assets.js';
import { AlertSpan } from '../../../common/enums/observability.js';
import { recordAlertSpan } from '../../../common/observability/span-errors.js';
import type { RegisterAssetVersionDto } from './dto/index.js';

/**
 * I-13 "asset registration rejected": one structured warning whose `event`
 * field the log search matches, and a named span the Grafana alert counts
 * through span metrics (Q-OB-04, docs/alerts.md).
 */
export const alertRejected = (
    logger: Logger,
    {
        modelCode,
        version,
    }: Pick<RegisterAssetVersionDto, 'modelCode' | 'version'>,
    missingCodes: readonly string[],
): void => {
    logger.warn({
        event: ASSET_REJECTED_EVENT,
        model: modelCode,
        version,
        missingCount: missingCodes.length,
        missingCodes: missingCodes.slice(0, ASSET_REJECTED_LOG_CODES),
    });
    recordAlertSpan(AlertSpan.ASSET_REGISTRATION_REJECTED, {
        'asset.model': modelCode,
        'asset.version': version,
        'asset.missing_count': missingCodes.length,
    });
};
