import { Injectable } from '@nestjs/common';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { ARTICLE_NOT_FOUND } from '../../../common/enums/journal.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { ArticleRepo } from '../../../common/repos/article.repo.js';
import { ArticleCursor } from './article-cursor.js';
import {
    adminArticleListSelect,
    adminArticleSelect,
    afterCursor,
    articleOrder,
    type AdminArticleDto,
    type AdminArticlePageDto,
    type AdminArticleQueryDto,
} from './dto/index.js';

/** S-12 reads: every article, drafts included, fields as stored. */
@Injectable()
export class AdminArticlesService {
    constructor(
        private readonly articleRepo: ArticleRepo,
        private readonly cursor: ArticleCursor,
    ) {}

    /** E-21: last edited first, keyset-paged on (updatedAt, id). */
    async list({
        status,
        category,
        limit,
        cursor,
    }: AdminArticleQueryDto): Promise<AdminArticlePageDto> {
        const after = this.cursor.decode(cursor);
        const rows = await this.articleRepo.findMany({
            where: {
                AND: [
                    status ? { status } : {},
                    category ? { category } : {},
                    afterCursor('updatedAt', after),
                ],
            },
            orderBy: articleOrder('updatedAt'),
            take: limit + 1,
            select: adminArticleListSelect,
        });
        const page = this.cursor.page(rows, limit, (row) => row.updatedAt);
        return { items: page.rows, nextCursor: page.nextCursor };
    }

    /** E-22: the stored article, raw SEO fields included. */
    async get(id: string): Promise<AdminArticleDto> {
        const article = await this.articleRepo.findUnique({
            where: { id },
            select: adminArticleSelect,
        });
        if (!article) {
            throw new AppException(
                ErrorCode.ARTICLE_NOT_FOUND,
                ARTICLE_NOT_FOUND,
            );
        }
        return article;
    }
}
