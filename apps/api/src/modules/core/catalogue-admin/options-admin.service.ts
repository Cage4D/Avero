import { Injectable } from '@nestjs/common';
import { STILL_REFERENCED } from '../../../common/enums/catalogue-admin.js';
import type { AuthUser } from '../../../common/security/index.js';
import { changedFields } from '../../../lib/catalogue-guards/index.js';
import { toAdminOption } from './catalogue-admin.mapper.js';
import { CODE_TAKEN, codeInUse, notFound } from './catalogue-errors.js';
import {
    assertCodeFree,
    assertDefaultsCrossCategories,
    categoryId,
} from './option-guards.js';
import { rejectNulls } from './catalogue-nulls.js';
import {
    CatalogueWriteService,
    type WriteResult,
} from './catalogue-write.service.js';
import {
    adminOptionSelect,
    type AdminOptionDto,
    type CreateOptionDto,
    type UpdateOptionDto,
} from './dto/index.js';

const NULLABLE = ['description', 'swatchHex', 'thumbnailUrl'] as const;

/** E-30: options. `isDefault`, `categoryCode` and `sortOrder` bump the version. */
@Injectable()
export class OptionsAdminService {
    constructor(private readonly writes: CatalogueWriteService) {}

    create(
        { categoryCode, ...dto }: CreateOptionDto,
        user: AuthUser,
    ): Promise<WriteResult<AdminOptionDto>> {
        return this.writes.write({
            resource: 'options',
            op: 'created',
            user,
            codes: CODE_TAKEN,
            run: async (tx) => {
                const row = await tx.options.createOption({
                    data: {
                        ...dto,
                        categoryId: await categoryId(tx, categoryCode),
                    },
                    select: adminOptionSelect,
                });
                return { item: toAdminOption(row), label: row.code };
            },
        });
    }

    update(
        id: string,
        dto: UpdateOptionDto,
        user: AuthUser,
    ): Promise<WriteResult<AdminOptionDto>> {
        rejectNulls(dto, NULLABLE);
        const { categoryCode, ...fields } = dto;
        return this.writes.write({
            resource: 'options',
            op: 'updated',
            user,
            codes: CODE_TAKEN,
            run: async (tx) => {
                const before = await tx.options.findOption({
                    where: { id },
                    select: adminOptionSelect,
                });
                if (!before) throw notFound();
                const renamed =
                    fields.code !== undefined && fields.code !== before.code;
                if (renamed) await assertCodeFree(tx, before.code);
                const moved =
                    categoryCode !== undefined &&
                    categoryCode !== before.category.code;
                if (moved)
                    await assertDefaultsCrossCategories(tx, id, categoryCode);
                const row = await tx.options.updateOption({
                    where: { id },
                    data: {
                        ...fields,
                        ...(moved && {
                            categoryId: await categoryId(tx, categoryCode),
                        }),
                    },
                    select: adminOptionSelect,
                });
                const offeredOn = renamed
                    ? await tx.rules.findManyTrimOptions({
                          where: { optionId: id },
                          select: { trim: { select: { modelId: true } } },
                      })
                    : [];
                return {
                    item: toAdminOption(row),
                    label: row.code,
                    changes: changedFields(
                        { ...before, categoryCode: before.category.code },
                        { ...dto },
                    ),
                    // F-15: a renamed offered option has no variant under its new code yet.
                    warnModelIds: offeredOn.map((o) => o.trim.modelId),
                };
            },
        });
    }

    /** Referenced codes stay; offered or ruled options must be withdrawn first (D7). */
    async remove(id: string, user: AuthUser): Promise<void> {
        await this.writes.write({
            resource: 'options',
            op: 'deleted',
            user,
            run: async (tx) => {
                const option = await tx.options.findOption({
                    where: { id },
                    select: {
                        code: true,
                        _count: {
                            select: {
                                trims: true,
                                rulesAsSubject: true,
                                rulesAsTarget: true,
                            },
                        },
                    },
                });
                if (!option) throw notFound();
                await assertCodeFree(tx, option.code);
                const { trims, rulesAsSubject, rulesAsTarget } = option._count;
                if (trims + rulesAsSubject + rulesAsTarget > 0)
                    throw codeInUse(STILL_REFERENCED, {
                        trimOptions: trims,
                        rules: rulesAsSubject + rulesAsTarget,
                    });
                await tx.options.deleteOption({
                    where: { id },
                    select: { id: true },
                });
                return { item: undefined, label: option.code };
            },
        });
    }
}
