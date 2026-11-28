import { Injectable } from '@nestjs/common';
import { ModelStatus } from '../../../../generated/prisma/enums.js';
import {
    CatalogueRepo,
    type CatalogueStamps,
} from '../../../common/repos/catalogue.repo.js';
import { EtagContext } from '../../../common/cache/etag-context.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import {
    Currency,
    MODEL_NOT_FOUND,
    NO_RULES_VERSION,
} from '../../../common/enums/catalogue.js';
import { catalogueEtag, configuratorEtag } from '../../../lib/etag.js';
import { rulesSnapshotOf } from '../../../lib/configurator-snapshot.js';
import { validateSelection } from '../../../lib/rules-engine/index.js';
import { ConfiguratorSnapshotService } from './configurator-snapshot.service.js';
import { parseTrimSpecs } from '../../../lib/trim-specs.js';
import {
    lineupSelect,
    modelDetailSelect,
    type ConfiguratorResponse,
    type LineupResponse,
    type ModelResponse,
} from './dto/index.js';

/** S-04: lineup, model detail, and the E-03 payload shaped from S-03. */
@Injectable()
export class CatalogueService {
    constructor(
        private readonly catalogueRepo: CatalogueRepo,
        private readonly etag: EtagContext,
        private readonly snapshots: ConfiguratorSnapshotService,
    ) {}

    /** E-01: every model, teasers included (BR-05), in lineup order. */
    async findLineup(): Promise<LineupResponse> {
        const { models, stamps } = await this.catalogueRepo.readLineup({
            select: lineupSelect,
            orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
        });
        this.setCatalogueEtag(stamps);
        return { items: models };
    }

    /** E-02: model detail. Teasers return no trims (BR-05). */
    async findModel(code: string): Promise<ModelResponse> {
        const { model, stamps } = await this.catalogueRepo.readModelDetail({
            where: { code },
            select: modelDetailSelect,
        });
        if (!model) {
            throw new AppException(ErrorCode.MODEL_NOT_FOUND, MODEL_NOT_FOUND);
        }
        this.setCatalogueEtag(stamps);
        const trims =
            model.status === ModelStatus.live
                ? model.trims.map(({ specs, ...trim }) => ({
                      ...trim,
                      currency: Currency.EUR,
                      specs: parseTrimSpecs(specs),
                  }))
                : [];
        return { ...model, trims };
    }

    /**
     * E-03: S-03's snapshot plus each trim's `defaults`, which are what S-01
     * selects when nothing is chosen (included options are not defaults).
     * Engine errors (corrupt snapshot, price overflow) surface as INTERNAL_ERROR.
     */
    async findConfigurator(code: string): Promise<ConfiguratorResponse> {
        const snapshot = await this.snapshots.load(code);
        const payload: ConfiguratorResponse = {
            model: snapshot.model,
            rulesVersion: snapshot.rulesVersion,
            currency: Currency.EUR,
            trims: snapshot.trims.map((trim) => ({
                ...trim,
                defaults: validateSelection(rulesSnapshotOf(snapshot, trim), [])
                    .selected,
            })),
            categories: snapshot.categories.map((category) => ({
                code: category.code,
                name: category.name,
                selection: category.selection,
                required: category.required,
                options: snapshot.options
                    .filter((o) => o.category === category.code)
                    .map((o) => ({
                        code: o.code,
                        name: o.name,
                        description: o.description,
                        swatchHex: o.swatchHex,
                        thumbnailUrl: o.thumbnailUrl,
                        prices: o.prices,
                    })),
            })),
            rules: snapshot.rules,
        };
        this.etag.set(configuratorEtag(payload));
        return payload;
    }

    private setCatalogueEtag(stamps: CatalogueStamps): void {
        this.etag.set(
            catalogueEtag({
                rulesVersion: stamps.rulesVersion ?? NO_RULES_VERSION,
                modelUpdatedAt: stamps.modelUpdatedAt,
                trimUpdatedAt: stamps.trimUpdatedAt,
            }),
        );
    }
}
