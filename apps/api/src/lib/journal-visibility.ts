import {
    ARTICLE_VISIBILITY,
    type ArticleStatusValue,
} from '../common/enums/journal.js';

export interface VisibilityFields {
    status: ArticleStatusValue;
    publishedAt: Date | null;
}

const among = (
    statuses: readonly ArticleStatusValue[],
    status: ArticleStatusValue,
): boolean => statuses.includes(status);

/**
 * S-11 / BR-28: evaluates `ARTICLE_VISIBILITY` for one article. The journal's
 * database filter states the same rule, so list, detail and revalidation agree.
 * A visible article always has a `publishedAt`: the lifecycle never stores a
 * published one without it, and E-06 pages and dates by it.
 */
export const isVisible = (article: VisibilityFields, now: Date): boolean => {
    if (article.publishedAt === null) return false;
    return (
        among(ARTICLE_VISIBILITY.always, article.status) ||
        (among(ARTICLE_VISIBILITY.whenDue, article.status) &&
            article.publishedAt.getTime() <= now.getTime())
    );
};
