import { Prisma } from '../../../../../generated/prisma/client.js';
import { ARTICLE_VISIBILITY } from '../../../../common/enums/journal.js';
import type { CursorPosition } from '../../../../lib/cursor.js';

/**
 * S-11 / BR-28 as a filter: `ARTICLE_VISIBILITY` evaluated in the database, the
 * same rule `lib/journal-visibility` applies to one article.
 */
export const visibleWhere = (now: Date) =>
    ({
        publishedAt: { not: null },
        OR: [
            { status: { in: [...ARTICLE_VISIBILITY.always] } },
            {
                status: { in: [...ARTICLE_VISIBILITY.whenDue] },
                publishedAt: { lte: now },
            },
        ],
    }) satisfies Prisma.ArticleWhereInput;

/**
 * Keyset sort fields, both never null in the rows they page: public lists hold
 * only dated articles; admin lists hold drafts too, so they page by last edit.
 */
export type ArticleSortField = 'publishedAt' | 'updatedAt';

/** Narrows a date condition to one sort field, keeping Prisma's typing. */
const onField = (
    field: ArticleSortField,
    condition: Date | { lt: Date },
): Prisma.ArticleWhereInput =>
    field === 'publishedAt'
        ? { publishedAt: condition }
        : { updatedAt: condition };

/** Newest first; `id` breaks ties so the order is total. */
export const articleOrder = (
    field: ArticleSortField,
): Prisma.ArticleOrderByWithRelationInput[] => [
    field === 'publishedAt' ? { publishedAt: 'desc' } : { updatedAt: 'desc' },
    { id: 'desc' },
];

/** Rows strictly after `after` in `articleOrder(field)`. */
export const afterCursor = (
    field: ArticleSortField,
    after: CursorPosition | undefined,
): Prisma.ArticleWhereInput =>
    after
        ? {
              OR: [
                  onField(field, { lt: after.at }),
                  { AND: [onField(field, after.at), { id: { lt: after.id } }] },
              ],
          }
        : {};
