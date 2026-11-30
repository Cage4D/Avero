import { Injectable } from '@nestjs/common';
import {
    CATEGORY_CODE_LOCKED,
    STILL_REFERENCED,
} from '../../../common/enums/catalogue-admin.js';
import type { CatalogueAdminQueries } from '../../../common/repos/catalogue-admin.repo.js';
import type { AuthUser } from '../../../common/security/index.js';
import { changedFields } from '../../../lib/catalogue-guards/index.js';
import { CODE_TAKEN, codeInUse, notFound } from './catalogue-errors.js';
import { rejectNulls } from './catalogue-nulls.js';
import {
    CatalogueWriteService,
    type WriteResult,
} from './catalogue-write.service.js';
import {
    adminCategorySelect,
    type AdminCategoryDto,
    type CreateCategoryDto,
    type UpdateCategoryDto,
} from './dto/index.js';

/**
 * E-29: option categories. `selection`, `required` and `sortOrder` bump the
 * version (the engine orders defaults and fixes by it); `rendersIn3d` does not,
 * but turning it on returns F-15 warnings for the models that sell its options.
 */
@Injectable()
export class CategoriesAdminService {
    constructor(private readonly writes: CatalogueWriteService) {}

    create(
        dto: CreateCategoryDto,
        user: AuthUser,
    ): Promise<WriteResult<AdminCategoryDto>> {
        return this.writes.write({
            resource: 'categories',
            op: 'created',
            user,
            codes: CODE_TAKEN,
            run: async (tx) => {
                const item = await tx.options.createCategory({
                    data: dto,
                    select: adminCategorySelect,
                });
                return { item, label: item.code };
            },
        });
    }

    update(
        id: string,
        dto: UpdateCategoryDto,
        user: AuthUser,
    ): Promise<WriteResult<AdminCategoryDto>> {
        rejectNulls(dto);
        return this.writes.write({
            resource: 'categories',
            op: 'updated',
            user,
            codes: CODE_TAKEN,
            run: async (tx) => {
                const before = await tx.options.findCategory({
                    where: { id },
                    select: {
                        ...adminCategorySelect,
                        _count: { select: { options: true } },
                    },
                });
                if (!before) throw notFound();
                // Phase 3 §8: category codes are a fixed set once in use (D6).
                if (
                    dto.code !== undefined &&
                    dto.code !== before.code &&
                    before._count.options > 0
                )
                    throw codeInUse(CATEGORY_CODE_LOCKED, { ...before._count });
                const item = await tx.options.updateCategory({
                    where: { id },
                    data: dto,
                    select: adminCategorySelect,
                });
                return {
                    item,
                    label: item.code,
                    changes: changedFields(before, { ...dto }),
                    warnModelIds:
                        !before.rendersIn3d && item.rendersIn3d
                            ? await this.modelsOffering(tx, id)
                            : [],
                };
            },
        });
    }

    /** F-15: models selling an option of this category, now expected in the GLB. */
    private async modelsOffering(
        tx: CatalogueAdminQueries,
        categoryId: string,
    ): Promise<string[]> {
        const offers = await tx.rules.findManyTrimOptions({
            where: { option: { categoryId } },
            select: { trim: { select: { modelId: true } } },
        });
        return offers.map((offer) => offer.trim.modelId);
    }

    async remove(id: string, user: AuthUser): Promise<void> {
        await this.writes.write({
            resource: 'categories',
            op: 'deleted',
            user,
            run: async (tx) => {
                const category = await tx.options.findCategory({
                    where: { id },
                    select: {
                        code: true,
                        _count: { select: { options: true } },
                    },
                });
                if (!category) throw notFound();
                if (category._count.options > 0)
                    throw codeInUse(STILL_REFERENCED, { ...category._count });
                await tx.options.deleteCategory({
                    where: { id },
                    select: { id: true },
                });
                return { item: undefined, label: category.code };
            },
        });
    }
}
