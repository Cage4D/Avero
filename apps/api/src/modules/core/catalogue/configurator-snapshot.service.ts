import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../../generated/prisma/client.js';
import { ModelStatus } from '../../../../generated/prisma/enums.js';
import { CatalogueRepo } from '../../../common/repos/catalogue.repo.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import {
    MODEL_NOT_CONFIGURABLE,
    MODEL_NOT_FOUND,
    NO_RULES_VERSION,
    OPTION_NOT_AVAILABLE,
    TRIM_NOT_FOUND,
} from '../../../common/enums/catalogue.js';
import { buildCatalogueSnapshot } from '../../../lib/configurator-snapshot.js';
import type { CatalogueSnapshot } from '../../../lib/configurator-snapshot.types.js';
import type { RulesSnapshot } from '../../../lib/rules-engine/index.js';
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

    /** E-03: the snapshot for a model code. */
    load(code: string): Promise<CatalogueSnapshot> {
        return this.read(
            { code },
            () => new AppException(ErrorCode.MODEL_NOT_FOUND, MODEL_NOT_FOUND),
        );
    }

    /** E-09, E-10: the snapshot of the model a trim belongs to. */
    loadByTrim(trimCode: string): Promise<CatalogueSnapshot> {
        return this.read(
            { trims: { some: { code: trimCode } } },
            () => new AppException(ErrorCode.TRIM_NOT_FOUND, TRIM_NOT_FOUND),
        );
    }

    /**
     * S-03: every selected code must be offered on the trim, or
     * OPTION_NOT_AVAILABLE lists the ones that are not, in request order.
     */
    assertOffered(snapshot: RulesSnapshot, selected: readonly string[]): void {
        const offered = new Set(snapshot.options.map((o) => o.code));
        const codes = selected.filter((code) => !offered.has(code));
        if (codes.length > 0) {
            throw new AppException(
                ErrorCode.OPTION_NOT_AVAILABLE,
                OPTION_NOT_AVAILABLE,
                { codes },
            );
        }
    }

    private async read(
        modelWhere: Prisma.ModelWhereInput,
        notFound: () => AppException,
    ): Promise<CatalogueSnapshot> {
        const ofModel = { model: modelWhere };
        const { model, trimOptions, rules, rulesVersion } =
            await this.catalogueRepo.readConfiguratorSnapshot({
                model: { where: modelWhere, select: snapshotModelSelect },
                trimOptions: {
                    where: { trim: ofModel },
                    select: snapshotTrimOptionSelect,
                },
                rules: {
                    where: { OR: [{ trimId: null }, { trim: ofModel }] },
                    select: snapshotRuleSelect,
                },
            });

        if (!model) throw notFound();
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
