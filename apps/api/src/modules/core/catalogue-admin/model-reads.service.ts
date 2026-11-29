import { Injectable } from '@nestjs/common';
import { CatalogueAdminRepo } from '../../../common/repos/catalogue-admin.repo.js';
import { toAdminTrim, toAdminTrimOption } from './catalogue-admin.mapper.js';
import { notFound } from './catalogue-errors.js';
import { afterRank, RANK_ORDER } from './catalogue-nulls.js';
import { CataloguePager } from './catalogue-pager.js';
import {
    adminModelSelect,
    adminTrimOptionSelect,
    adminTrimSelect,
    type AdminModelDto,
    type AdminModelPageDto,
    type AdminTrimDto,
    type AdminTrimOptionPageDto,
    type AdminTrimPageDto,
    type CatalogueListQueryDto,
    type TrimListQueryDto,
} from './dto/index.js';

/** E-27, E-28, E-31 reads: models and trims by (sortOrder, id); a trim's options by option order. */
@Injectable()
export class ModelReadsService {
    constructor(
        private readonly repo: CatalogueAdminRepo,
        private readonly pager: CataloguePager,
    ) {}

    async listModels({
        limit,
        cursor,
    }: CatalogueListQueryDto): Promise<AdminModelPageDto> {
        const rows = await this.repo.models.findManyModels({
            where: afterRank(this.pager.rank(cursor)),
            orderBy: [...RANK_ORDER],
            take: limit + 1,
            select: adminModelSelect,
        });
        const page = this.pager.pageByRank(rows, limit, (r) => ({
            rank: r.sortOrder,
            id: r.id,
        }));
        return { items: page.rows, nextCursor: page.nextCursor };
    }

    async getModel(id: string): Promise<AdminModelDto> {
        const model = await this.repo.models.findModel({
            where: { id },
            select: adminModelSelect,
        });
        if (!model) throw notFound();
        return model;
    }

    async listTrims({
        limit,
        cursor,
        modelCode,
    }: TrimListQueryDto): Promise<AdminTrimPageDto> {
        const rows = await this.repo.models.findManyTrims({
            where: {
                AND: [
                    modelCode ? { model: { code: modelCode } } : {},
                    afterRank(this.pager.rank(cursor)),
                ],
            },
            orderBy: [...RANK_ORDER],
            take: limit + 1,
            select: adminTrimSelect,
        });
        const page = this.pager.pageByRank(rows, limit, (r) => ({
            rank: r.sortOrder,
            id: r.id,
        }));
        return {
            items: page.rows.map(toAdminTrim),
            nextCursor: page.nextCursor,
        };
    }

    async getTrim(id: string): Promise<AdminTrimDto> {
        const trim = await this.repo.models.findTrim({
            where: { id },
            select: adminTrimSelect,
        });
        if (!trim) throw notFound();
        return toAdminTrim(trim);
    }

    /** In the option sort order, keyset-paged on (option.sortOrder, optionId). */
    async listTrimOptions(
        trimId: string,
        { limit, cursor }: CatalogueListQueryDto,
    ): Promise<AdminTrimOptionPageDto> {
        const trim = await this.repo.models.findTrim({
            where: { id: trimId },
            select: { id: true },
        });
        if (!trim) throw notFound();
        const after = this.pager.rank(cursor);
        const rows = await this.repo.rules.findManyTrimOptions({
            where: {
                trimId,
                ...(after && {
                    OR: [
                        { option: { sortOrder: { gt: after.rank } } },
                        {
                            option: { sortOrder: after.rank },
                            optionId: { gt: after.id },
                        },
                    ],
                }),
            },
            orderBy: [{ option: { sortOrder: 'asc' } }, { optionId: 'asc' }],
            take: limit + 1,
            select: adminTrimOptionSelect,
        });
        const page = this.pager.pageByRank(rows, limit, (r) => ({
            rank: r.option.sortOrder,
            id: r.optionId,
        }));
        return {
            items: page.rows.map(toAdminTrimOption),
            nextCursor: page.nextCursor,
        };
    }
}
