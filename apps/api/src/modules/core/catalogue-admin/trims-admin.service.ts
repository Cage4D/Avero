import { Injectable } from '@nestjs/common';
import { CODE_IN_USE_BY_BUILDS } from '../../../common/enums/catalogue-admin.js';
import { validationFailed } from '../../../common/errors/validation.js';
import type { AuthUser } from '../../../common/security/index.js';
import { changedFields } from '../../../lib/catalogue-guards/index.js';
import { trimSpecsSchema } from '../../../lib/trim-specs.js';
import { toAdminTrim } from './catalogue-admin.mapper.js';
import {
    CODE_TAKEN,
    codeInUse,
    notFound,
    unknownReference,
} from './catalogue-errors.js';
import { rejectNulls } from './catalogue-nulls.js';
import {
    CatalogueWriteService,
    type WriteResult,
} from './catalogue-write.service.js';
import {
    adminTrimSelect,
    type AdminTrimDto,
    type CreateTrimDto,
    type UpdateTrimDto,
} from './dto/index.js';

/** D-02: the spec sheet is validated on write; issues are reported under `specs.*`. */
const checkSpecs = (specs: unknown): void => {
    if (specs === undefined) return;
    const result = trimSpecsSchema.safeParse(specs);
    if (!result.success)
        throw validationFailed(
            result.error.issues.map((issue) => ({
                path: ['specs', ...issue.path.map(String)].join('.'),
                rule: issue.code,
                message: issue.message,
            })),
        );
};

/** E-28: trims. `basePrice`, create and delete bump the version. */
@Injectable()
export class TrimsAdminService {
    constructor(private readonly writes: CatalogueWriteService) {}

    create(
        { modelCode, ...dto }: CreateTrimDto,
        user: AuthUser,
    ): Promise<WriteResult<AdminTrimDto>> {
        checkSpecs(dto.specs);
        return this.writes.write({
            resource: 'trims',
            op: 'created',
            user,
            codes: CODE_TAKEN,
            run: async (tx) => {
                const model = await tx.models.findModel({
                    where: { code: modelCode },
                    select: { id: true },
                });
                if (!model) throw unknownReference('modelCode');
                const row = await tx.models.createTrim({
                    data: { ...dto, modelId: model.id },
                    select: adminTrimSelect,
                });
                return { item: toAdminTrim(row), label: row.code };
            },
        });
    }

    update(
        id: string,
        dto: UpdateTrimDto,
        user: AuthUser,
    ): Promise<WriteResult<AdminTrimDto>> {
        rejectNulls(dto);
        checkSpecs(dto.specs);
        return this.writes.write({
            resource: 'trims',
            op: 'updated',
            user,
            codes: CODE_TAKEN,
            run: async (tx) => {
                const before = await tx.models.findTrim({
                    where: { id },
                    select: adminTrimSelect,
                });
                if (!before) throw notFound();
                // Builds snapshot the trim code (Phase 3 §8).
                if (
                    dto.code !== undefined &&
                    dto.code !== before.code &&
                    (await tx.guards.trimHasBuilds(id))
                )
                    throw codeInUse(CODE_IN_USE_BY_BUILDS, { builds: true });
                const row = await tx.models.updateTrim({
                    where: { id },
                    data: dto,
                    select: adminTrimSelect,
                });
                return {
                    item: toAdminTrim(row),
                    label: row.code,
                    changes: changedFields(before, { ...dto }),
                };
            },
        });
    }

    /** Builds keep a trim alive; otherwise its availability (FK cascade) and scoped rules go with it. */
    async remove(id: string, user: AuthUser): Promise<void> {
        await this.writes.write({
            resource: 'trims',
            op: 'deleted',
            user,
            run: async (tx) => {
                const trim = await tx.models.findTrim({
                    where: { id },
                    select: { code: true },
                });
                if (!trim) throw notFound();
                if (await tx.guards.trimHasBuilds(id))
                    throw codeInUse(CODE_IN_USE_BY_BUILDS, { builds: true });
                await tx.rules.deleteRulesOfTrim(id);
                await tx.models.deleteTrim({
                    where: { id },
                    select: { id: true },
                });
                return { item: undefined, label: trim.code };
            },
        });
    }
}
