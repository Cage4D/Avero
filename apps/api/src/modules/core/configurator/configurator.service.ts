import { Injectable } from '@nestjs/common';
import { AppException } from '../../../common/errors/app.exception.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { TRIM_NOT_FOUND } from '../../../common/enums/catalogue.js';
import { rulesSnapshotFor } from '../../../lib/configurator-snapshot.js';
import {
    validateSelection,
    type ValidationResult,
} from '../../../lib/rules-engine/index.js';
import { ConfiguratorSnapshotService } from '../catalogue/configurator-snapshot.service.js';
import type { ValidateSelectionDto } from './dto/index.js';

/**
 * E-09: S-03 snapshot for the trim's model → the offered-codes check →
 * S-01. Business outcomes are conflicts in the result, so a valid and an
 * invalid selection both return normally (200).
 */
@Injectable()
export class ConfiguratorService {
    constructor(private readonly snapshots: ConfiguratorSnapshotService) {}

    async validate({
        trim,
        selected,
    }: ValidateSelectionDto): Promise<ValidationResult> {
        const snapshot = await this.snapshots.loadByTrim(trim);
        // The model was found through this trim, so this only guards the type.
        const input = rulesSnapshotFor(snapshot, trim);
        if (!input) {
            throw new AppException(ErrorCode.TRIM_NOT_FOUND, TRIM_NOT_FOUND);
        }
        this.snapshots.assertOffered(input, selected);
        return validateSelection(input, selected);
    }
}
