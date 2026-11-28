import { Injectable } from '@nestjs/common';
import { ModelStatus } from '../../../../generated/prisma/enums.js';
import { CatalogueRepo } from '../../../common/repos/catalogue.repo.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import {
    MODEL_NOT_CONFIGURABLE,
    MODEL_NOT_FOUND,
    NO_RULES_VERSION,
} from '../../../common/enums/catalogue.js';
import { buildCatalogueSnapshot } from '../../../lib/configurator-snapshot.js';
import type { CatalogueSnapshot } from '../../../lib/configurator-snapshot.types.js';
import {
    snapshotModelSelect,
    snapshotRuleSelect,
    snapshotTrimOptionSelect,
} from './dto/index.js';

/**
 * S-03: one consistent catalogue snapshot for a model, read in a single
 * repeatable-read transaction so `rulesVersion` matches the data. No memo:
 * display fields and sort orders change without a version bump.
 */
@Injectable()
export class ConfiguratorSnapshotService {
    constructor(private readonly catalogueRepo: CatalogueRepo) {}

    async load(code: string): Promise<CatalogueSnapshot> {
        const modelOfCode = { model: { code } };
        const { model, trimOptions, rules, rulesVersion } =
            await this.catalogueRepo.readConfiguratorSnapshot({
                model: { where: { code }, select: snapshotModelSelect },
                trimOptions: {
                    where: { trim: modelOfCode },
                    select: snapshotTrimOptionSelect,
                },
                rules: {
                    where: { OR: [{ trimId: null }, { trim: modelOfCode }] },
                    select: snapshotRuleSelect,
                },
            });

        if (!model) {
            throw new AppException(ErrorCode.MODEL_NOT_FOUND, MODEL_NOT_FOUND);
        }
        if (model.status !== ModelStatus.live) {
            throw new AppException(
                ErrorCode.MODEL_NOT_CONFIGURABLE,
                MODEL_NOT_CONFIGURABLE,
            );
        }
        return buildCatalogueSnapshot({
            model,
            trimOptions,
            rules,
            rulesVersion: rulesVersion ?? NO_RULES_VERSION,
        });
    }
}
