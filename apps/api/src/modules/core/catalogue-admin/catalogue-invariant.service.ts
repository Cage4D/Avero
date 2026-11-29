import { Injectable } from '@nestjs/common';
import { ModelStatus } from '../../../../generated/prisma/enums.js';
import { NO_RULES_VERSION } from '../../../common/enums/catalogue.js';
import { CATALOGUE_INVARIANT_MESSAGE } from '../../../common/enums/catalogue-admin.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { AppException } from '../../../common/errors/app.exception.js';
import type { CatalogueAdminQueries } from '../../../common/repos/catalogue-admin.repo.js';
import { invariantIssues } from '../../../lib/catalogue-guards/index.js';
import {
    buildCatalogueSnapshot,
    rulesSnapshotOf,
} from '../../../lib/configurator-snapshot.js';
import {
    snapshotModelSelect,
    snapshotRuleSelect,
    snapshotTrimOptionSelect,
} from '../catalogue/dto/index.js';

const LIVE = { status: ModelStatus.live };

/**
 * S-05 step 4: INV-02 over every trim of every live model, read inside the
 * write's transaction after the change, so a violating write rolls back.
 * Reuses S-03's snapshot shaping so the check sees what the engine will see.
 */
@Injectable()
export class CatalogueInvariantService {
    async assert(tx: CatalogueAdminQueries): Promise<void> {
        const { models, trimOptions, rules } = await tx.guards.readSnapshotRows(
            {
                models: {
                    where: LIVE,
                    select: { ...snapshotModelSelect, id: true },
                },
                trimOptions: {
                    where: { trim: { model: LIVE } },
                    select: snapshotTrimOptionSelect,
                },
                rules: {
                    where: {
                        OR: [{ trimId: null }, { trim: { model: LIVE } }],
                    },
                    select: snapshotRuleSelect,
                },
            },
        );

        const issues = models.flatMap((model) => {
            const trimIds = new Set(model.trims.map((t) => t.id));
            const snapshot = buildCatalogueSnapshot({
                model,
                trimOptions: trimOptions.filter((o) => trimIds.has(o.trimId)),
                rules: rules.filter(
                    (r) => r.trimId === null || trimIds.has(r.trimId),
                ),
                rulesVersion: NO_RULES_VERSION,
            });
            return snapshot.trims.flatMap((trim) =>
                invariantIssues(rulesSnapshotOf(snapshot, trim)).map(
                    (issue) => ({ model: model.code, ...issue }),
                ),
            );
        });

        if (issues.length > 0) {
            throw new AppException(
                ErrorCode.CATALOGUE_INVARIANT,
                CATALOGUE_INVARIANT_MESSAGE,
                { issues },
            );
        }
    }
}
