import { SEO_TITLE_SUFFIX } from '../../../common/enums/journal.js';
import type {
    ArticleDetailRow,
    ArticleDto,
    ArticleListItemDto,
    ArticleListRow,
} from './dto/index.js';

type Dated<R extends { publishedAt: Date | null }> = R & { publishedAt: Date };

/**
 * Public rows always have a date (the visibility filter requires one); this guard
 * lets the type say so instead of asserting it.
 */
export const hasDate = <R extends { publishedAt: Date | null }>(
    row: R,
): row is Dated<R> => row.publishedAt !== null;

/** E-06 item: the row without the cursor/ETag fields. */
export const toListItem = ({
    slug,
    title,
    excerpt,
    category,
    coverImageUrl,
    authorName,
    publishedAt,
}: Dated<ArticleListRow>): ArticleListItemDto => ({
    slug,
    title,
    excerpt,
    category,
    coverImageUrl,
    authorName,
    publishedAt,
});

/** D-10 "falls back when empty": blank counts as empty. */
const orFallback = (value: string | null, fallback: string): string =>
    value?.trim() ? value : fallback;

/** E-07: item fields, body, and SEO with the BR-29 fallbacks applied. */
export const toArticle = (row: Dated<ArticleDetailRow>): ArticleDto => ({
    ...toListItem(row),
    body: row.body,
    seo: {
        metaTitle: orFallback(row.metaTitle, row.title + SEO_TITLE_SUFFIX),
        metaDescription: orFallback(row.metaDescription, row.excerpt),
        ogImageUrl: orFallback(row.ogImageUrl, row.coverImageUrl),
    },
});
