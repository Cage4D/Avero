import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../../../common/security/index.js';
import { changedFields } from '../../../lib/catalogue-guards/index.js';
import { toAdminTrimOption } from './catalogue-admin.mapper.js';
import { CODE_TAKEN, notFound, unknownReference } from './catalogue-errors.js';
import {
    CatalogueWriteService,
    type WriteResult,
} from './catalogue-write.service.js';
import {
    adminTrimOptionSelect,
    type AdminTrimOptionDto,
    type CreateTrimOptionDto,
    type UpdateTrimOptionDto,
} from './dto/index.js';

const key = (trimId: string, optionId: string) => ({
    trimId_optionId: { trimId, optionId },
});

/** E-31: what a trim offers and at what price. Every write bumps the version. */
@Injectable()
export class TrimOptionsAdminService {
    constructor(private readonly writes: CatalogueWriteService) {}

    /** Offering an option may leave the live 3D asset without its variant (F-15 warning). */
    create(
        trimId: string,
        { optionCode, price }: CreateTrimOptionDto,
        user: AuthUser,
    ): Promise<WriteResult<AdminTrimOptionDto>> {
        return this.writes.write({
            resource: 'trimOptions',
            op: 'created',
            user,
            codes: CODE_TAKEN,
            run: async (tx) => {
                const trim = await tx.models.findTrim({
                    where: { id: trimId },
                    select: { modelId: true },
                });
                if (!trim) throw notFound();
                const option = await tx.options.findOption({
                    where: { code: optionCode },
                    select: { id: true },
                });
                if (!option) throw unknownReference('optionCode');
                const row = await tx.rules.createTrimOption({
                    data: { trimId, optionId: option.id, price },
                    select: adminTrimOptionSelect,
                });
                return {
                    item: toAdminTrimOption(row),
                    label: `${row.trim.code}/${row.option.code}`,
                    warnModelIds: [trim.modelId],
                };
            },
        });
    }

    update(
        trimId: string,
        optionId: string,
        dto: UpdateTrimOptionDto,
        user: AuthUser,
    ): Promise<WriteResult<AdminTrimOptionDto>> {
        return this.writes.write({
            resource: 'trimOptions',
            op: 'updated',
            user,
            run: async (tx) => {
                const before = await tx.rules.findTrimOption({
                    where: key(trimId, optionId),
                    select: adminTrimOptionSelect,
                });
                if (!before) throw notFound();
                const row = await tx.rules.updateTrimOption({
                    where: key(trimId, optionId),
                    data: { price: dto.price },
                    select: adminTrimOptionSelect,
                });
                return {
                    item: toAdminTrimOption(row),
                    label: `${row.trim.code}/${row.option.code}`,
                    changes: changedFields(before, { price: dto.price }),
                };
            },
        });
    }

    /** Withdrawing an option is how a referenced code leaves a trim (S-05 step 2). */
    async remove(
        trimId: string,
        optionId: string,
        user: AuthUser,
    ): Promise<void> {
        await this.writes.write({
            resource: 'trimOptions',
            op: 'deleted',
            user,
            run: async (tx) => {
                const row = await tx.rules.findTrimOption({
                    where: key(trimId, optionId),
                    select: adminTrimOptionSelect,
                });
                if (!row) throw notFound();
                await tx.rules.deleteTrimOption({
                    where: key(trimId, optionId),
                    select: { price: true },
                });
                return {
                    item: undefined,
                    label: `${row.trim.code}/${row.option.code}`,
                };
            },
        });
    }
}
