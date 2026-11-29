import { Injectable } from '@nestjs/common';
import { NO_RULES_VERSION } from '../../../common/enums/catalogue.js';
import type {
    CatalogueResource,
    CatalogueWriteOp,
} from '../../../common/enums/catalogue-admin.js';
import {
    toAppException,
    type RepoErrorCodes,
} from '../../../common/errors/error-map.js';
import {
    CatalogueAdminRepo,
    type CatalogueAdminQueries,
} from '../../../common/repos/catalogue-admin.repo.js';
import type { AuthUser } from '../../../common/security/index.js';
import {
    bumpsVersion,
    revisionSummary,
    type FieldChange,
} from '../../../lib/catalogue-guards/index.js';
import { CatalogueInvariantService } from './catalogue-invariant.service.js';
import { CatalogueWarningsService } from './catalogue-warnings.service.js';
import type { CatalogueWarningDto } from './dto/index.js';

/** What a resource's write step hands back to the pipeline. */
export interface WriteOutcome<T> {
    item: T;
    /** The record's code (or a short description) for the revision summary. */
    label: string;
    /** Field changes on an update; decides the bump (Phase 4 §9). */
    changes?: FieldChange[];
    /** Models whose availability changed, checked against their live asset (F-15). */
    warnModelIds?: string[];
}

export interface CatalogueWrite<T> {
    resource: CatalogueResource;
    op: CatalogueWriteOp;
    user: AuthUser;
    /** How repository failures map, e.g. a unique violation to CODE_TAKEN. */
    codes?: RepoErrorCodes;
    /** Guards plus the write itself, inside the locked transaction. */
    run: (tx: CatalogueAdminQueries) => Promise<WriteOutcome<T>>;
}

export interface WriteResult<T> {
    item: T;
    rulesVersion: number;
    warnings: CatalogueWarningDto[];
}

/**
 * S-05 steps 2–6 for every E-27–E-32 write, in one transaction:
 * lock (D4) → guards and write → INV-02 → a CatalogueRevision when the change
 * bumps the version (INV-09). Warnings are computed after commit; they never
 * block a write.
 */
@Injectable()
export class CatalogueWriteService {
    constructor(
        private readonly repo: CatalogueAdminRepo,
        private readonly invariants: CatalogueInvariantService,
        private readonly warnings: CatalogueWarningsService,
    ) {}

    async write<T>(write: CatalogueWrite<T>): Promise<WriteResult<T>> {
        const outcome = await this.repo
            .transaction(async (tx) => {
                await tx.guards.lock();
                const result = await write.run(tx);
                await this.invariants.assert(tx);
                const changes = result.changes ?? [];
                const rulesVersion = bumpsVersion(
                    write.resource,
                    write.op,
                    changes,
                )
                    ? await tx.guards.recordRevision(
                          revisionSummary(
                              write.resource,
                              write.op,
                              result.label,
                              changes,
                          ),
                          write.user.id,
                      )
                    : ((await tx.guards.currentVersion()) ?? NO_RULES_VERSION);
                return { ...result, rulesVersion };
            })
            .catch((error: unknown) => {
                throw toAppException(error, write.codes);
            });
        return {
            item: outcome.item,
            rulesVersion: outcome.rulesVersion,
            warnings: await this.warnings.forModels(outcome.warnModelIds ?? []),
        };
    }
}
