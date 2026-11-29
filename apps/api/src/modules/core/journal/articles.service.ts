import { Inject, Injectable } from '@nestjs/common';
import { EtagContext } from '../../../common/cache/etag-context.js';
import { CLOCK, type Clock } from '../../../common/clock/clock.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { CATALOGUE_CODE_PATTERN } from '../../../common/enums/catalogue.js';
import {
    ARTICLE_NOT_FOUND,
    ARTICLE_SLUG_MAX_LENGTH,
} from '../../../common/enums/journal.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { ArticleRepo } from '../../../common/repos/article.repo.js';
import { articleEtag, journalListEtag } from '../../../lib/etag.js';
import { ArticleCursor } from './article-cursor.js';
import { hasDate, toArticle, toListItem } from './article.mapper.js';
import {
    afterCursor,
    articleDetailSelect,
    articleListSelect,
    articleOrder,
    visibleWhere,
    type ArticleDto,
    type ArticlePageDto,
    type ArticleQueryDto,
} from './dto/index.js';

const isSlug = (slug: string): boolean =>
    slug.length <= ARTICLE_SLUG_MAX_LENGTH && CATALOGUE_CODE_PATTERN.test(slug);

const notFound = () =>
    new AppException(ErrorCode.ARTICLE_NOT_FOUND, ARTICLE_NOT_FOUND);

/** S-11: the public journal. Only visible articles (BR-28) are ever read. */
@Injectable()
export class ArticlesService {
    constructor(
        private readonly articleRepo: ArticleRepo,
        private readonly cursor: ArticleCursor,
        private readonly etag: EtagContext,
        @Inject(CLOCK) private readonly clock: Clock,
    ) {}

    /** E-06: newest first, keyset-paged on (publishedAt, id). */
    async list({
        category,
        limit,
        cursor,
    }: ArticleQueryDto): Promise<ArticlePageDto> {
        const after = this.cursor.decode(cursor);
        const rows = await this.articleRepo.findMany({
            where: {
                AND: [
                    visibleWhere(this.clock.now()),
                    category ? { category } : {},
                    afterCursor('publishedAt', after),
                ],
            },
            orderBy: articleOrder('publishedAt'),
            take: limit + 1,
            select: articleListSelect,
        });
        const page = this.cursor.page(
            rows.filter(hasDate),
            limit,
            (row) => row.publishedAt,
        );
        this.etag.set(
            journalListEtag({
                items: page.rows,
                query: { category, limit, cursor },
            }),
        );
        return {
            items: page.rows.map(toListItem),
            nextCursor: page.nextCursor,
        };
    }

    /** E-07: one visible article; malformed, hidden and missing look the same (Q-ER-06). */
    async findBySlug(slug: string): Promise<ArticleDto> {
        if (!isSlug(slug)) throw notFound();
        const row = await this.articleRepo.findFirst({
            where: { AND: [{ slug }, visibleWhere(this.clock.now())] },
            select: articleDetailSelect,
        });
        if (!row || !hasDate(row)) throw notFound();
        this.etag.set(articleEtag(row));
        return toArticle(row);
    }
}
