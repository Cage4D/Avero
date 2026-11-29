import { Injectable } from '@nestjs/common';
import { CatalogueAdminRepo } from '../../../common/repos/catalogue-admin.repo.js';
import { toAdminOption, toAdminRule } from './catalogue-admin.mapper.js';
import { notFound } from './catalogue-errors.js';
import { afterRank, RANK_ORDER } from './catalogue-nulls.js';
import { CataloguePager } from './catalogue-pager.js';
import {
    adminCategorySelect,
    adminOptionSelect,
    adminRuleSelect,
    type AdminCategoryDto,
    type AdminCategoryPageDto,
    type AdminOptionDto,
    type AdminOptionPageDto,
    type AdminRuleDto,
    type AdminRulePageDto,
    type CatalogueListQueryDto,
    type OptionListQueryDto,
    type RuleListQueryDto,
} from './dto/index.js';

/** E-29, E-30, E-32 reads: categories and options by (sortOrder, id); rules oldest first. */
@Injectable()
export class OptionReadsService {
    constructor(
        private readonly repo: CatalogueAdminRepo,
        private readonly pager: CataloguePager,
    ) {}

    async listCategories({
        limit,
        cursor,
    }: CatalogueListQueryDto): Promise<AdminCategoryPageDto> {
        const rows = await this.repo.options.findManyCategories({
            where: afterRank(this.pager.rank(cursor)),
            orderBy: [...RANK_ORDER],
            take: limit + 1,
            select: adminCategorySelect,
        });
        const page = this.pager.pageByRank(rows, limit, (r) => ({
            rank: r.sortOrder,
            id: r.id,
        }));
        return { items: page.rows, nextCursor: page.nextCursor };
    }

    async getCategory(id: string): Promise<AdminCategoryDto> {
        const model = await this.repo.options.findCategory({
            where: { id },
            select: adminCategorySelect,
        });
        if (!model) throw notFound();
        return model;
    }

    async listOptions({
        limit,
        cursor,
        categoryCode,
    }: OptionListQueryDto): Promise<AdminOptionPageDto> {
        const rows = await this.repo.options.findManyOptions({
            where: {
                AND: [
                    categoryCode ? { category: { code: categoryCode } } : {},
                    afterRank(this.pager.rank(cursor)),
                ],
            },
            orderBy: [...RANK_ORDER],
            take: limit + 1,
            select: adminOptionSelect,
        });
        const page = this.pager.pageByRank(rows, limit, (r) => ({
            rank: r.sortOrder,
            id: r.id,
        }));
        return {
            items: page.rows.map(toAdminOption),
            nextCursor: page.nextCursor,
        };
    }

    async getOption(id: string): Promise<AdminOptionDto> {
        const option = await this.repo.options.findOption({
            where: { id },
            select: adminOptionSelect,
        });
        if (!option) throw notFound();
        return toAdminOption(option);
    }

    /** Oldest first, keyset-paged on (createdAt, id). */
    async listRules({
        limit,
        cursor,
        type,
        trimCode,
    }: RuleListQueryDto): Promise<AdminRulePageDto> {
        const after = this.pager.time(cursor);
        const rows = await this.repo.rules.findManyRules({
            where: {
                AND: [
                    type ? { type } : {},
                    trimCode ? { trim: { code: trimCode } } : {},
                    after
                        ? {
                              OR: [
                                  { createdAt: { gt: after.at } },
                                  { createdAt: after.at, id: { gt: after.id } },
                              ],
                          }
                        : {},
                ],
            },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            take: limit + 1,
            select: adminRuleSelect,
        });
        const page = this.pager.pageByTime(rows, limit, (r) => ({
            at: r.createdAt,
            id: r.id,
        }));
        return {
            items: page.rows.map(toAdminRule),
            nextCursor: page.nextCursor,
        };
    }

    async getRule(id: string): Promise<AdminRuleDto> {
        const rule = await this.repo.rules.findRule({
            where: { id },
            select: adminRuleSelect,
        });
        if (!rule) throw notFound();
        return toAdminRule(rule);
    }
}
