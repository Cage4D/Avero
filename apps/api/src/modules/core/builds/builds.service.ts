import { Inject, Injectable, Logger } from '@nestjs/common';
import { BuildRepo } from '../../../common/repos/build.repo.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { RepoError } from '../../../common/errors/repo.error.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import {
    RECORD_NOT_FOUND,
    UNIQUE_VIOLATION,
} from '../../../common/enums/prisma.js';
import {
    NO_RULES_VERSION,
    TRIM_NOT_FOUND,
} from '../../../common/enums/catalogue.js';
import {
    AVERO_CODE_MAX_ATTEMPTS,
    AVERO_CODE_RANDOM,
    BUILD_NOT_FOUND,
    CODE_GENERATION_FAILED,
    CONFIGURATION_INVALID,
} from '../../../common/enums/builds.js';
import {
    generateAveroCode,
    parseAveroCode,
    type RandomSource,
} from '../../../lib/avero-code.js';
import { rulesSnapshotFor } from '../../../lib/configurator-snapshot.js';
import {
    validateSelection,
    type ValidationResult,
} from '../../../lib/rules-engine/index.js';
import { ConfiguratorSnapshotService } from '../catalogue/configurator-snapshot.service.js';
import type { ValidateSelectionDto } from '../configurator/dto/index.js';
import {
    buildSelect,
    type BuildResponseDto,
    type BuildRow,
} from './dto/index.js';
import { toBuildResponse } from './build-response.mapper.js';

/**
 * S-07. Save: S-03 snapshot → S-01 → insert the result. The snapshot is read
 * in its own repeatable-read transaction, and the row stores exactly that
 * snapshot's prices and rules version, so the engine always runs on the
 * version it stores. The single-row insert is atomic and retried on a code
 * collision. Restore returns stored values only (BR-16).
 */
@Injectable()
export class BuildsService {
    private readonly logger = new Logger(BuildsService.name);

    constructor(
        private readonly snapshots: ConfiguratorSnapshotService,
        private readonly buildRepo: BuildRepo,
        @Inject(AVERO_CODE_RANDOM) private readonly random: RandomSource,
    ) {}

    /** E-10. */
    async save({ trim, selected }: ValidateSelectionDto) {
        const snapshot = await this.snapshots.loadByTrim(trim);
        // The model was found through this trim, so this only guards the type.
        const input = rulesSnapshotFor(snapshot, trim);
        if (!input) {
            throw new AppException(ErrorCode.TRIM_NOT_FOUND, TRIM_NOT_FOUND);
        }
        this.snapshots.assertOffered(input, selected);
        const result = validateSelection(input, selected);
        if (!result.valid) {
            throw new AppException(
                ErrorCode.CONFIGURATION_INVALID,
                CONFIGURATION_INVALID,
                { conflicts: result.conflicts },
            );
        }
        return toBuildResponse(await this.insert(result), result.rulesVersion);
    }

    /** E-05: malformed and unknown codes are the same BUILD_NOT_FOUND (Q-ER-07). */
    async restore(input: string): Promise<BuildResponseDto> {
        const code = parseAveroCode(input);
        if (!code) throw this.notFound();
        const [row, current] = await Promise.all([
            this.buildRepo.findUnique({ where: { code }, select: buildSelect }),
            this.buildRepo.currentRulesVersion(),
        ]);
        if (!row) throw this.notFound();
        return toBuildResponse(row, current ?? NO_RULES_VERSION);
    }

    /** One row; a `code` unique violation draws a new code, at most 5 times. */
    private async insert(result: ValidationResult): Promise<BuildRow> {
        for (let attempt = 1; attempt <= AVERO_CODE_MAX_ATTEMPTS; attempt++) {
            const code = generateAveroCode(this.random);
            try {
                return await this.buildRepo.create({
                    data: {
                        code,
                        trim: { connect: { code: result.trim } },
                        trimCode: result.trim,
                        selectedOptionCodes: result.selected,
                        includedOptionCodes: result.included,
                        basePrice: result.price.base,
                        optionsPrice: result.price.options,
                        totalPrice: result.price.total,
                        currency: result.price.currency,
                        rulesVersion: result.rulesVersion,
                    },
                    select: buildSelect,
                });
            } catch (error) {
                if (!(error instanceof RepoError)) throw error;
                // `code` is Build's only unique column besides the generated id.
                if (error.hasPrismaCode(UNIQUE_VIOLATION)) {
                    this.logger.warn(
                        `AVERO Code collision on attempt ${attempt}`,
                    );
                    continue;
                }
                // The trim was deleted between the snapshot and the insert.
                if (error.hasPrismaCode(RECORD_NOT_FOUND)) {
                    throw new AppException(
                        ErrorCode.TRIM_NOT_FOUND,
                        TRIM_NOT_FOUND,
                    );
                }
                throw error;
            }
        }
        throw new AppException(
            ErrorCode.CODE_GENERATION_FAILED,
            CODE_GENERATION_FAILED,
        );
    }

    private notFound(): AppException {
        return new AppException(ErrorCode.BUILD_NOT_FOUND, BUILD_NOT_FOUND);
    }
}
