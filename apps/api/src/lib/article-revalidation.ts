import {
    articlePath,
    articleTag,
    JOURNAL_PATH,
    JOURNAL_TAG,
} from '../common/enums/journal.js';
import { isVisible, type VisibilityFields } from './journal-visibility.js';

/** I-08 payload: cache tags and paths the frontend should drop. */
export interface RevalidationRequest {
    tags: string[];
    paths: string[];
}

/** Everything the public journal shows of an article, plus what decides visibility. */
export interface PublicArticle extends VisibilityFields {
    slug: string;
    title: string;
    excerpt: string;
    category: string;
    coverImageUrl: string;
    authorName: string;
    body: unknown;
    metaTitle: string | null;
    metaDescription: string | null;
    ogImageUrl: string | null;
}

const PUBLIC_FIELDS = [
    'slug',
    'title',
    'excerpt',
    'category',
    'coverImageUrl',
    'authorName',
    'metaTitle',
    'metaDescription',
    'ogImageUrl',
] as const satisfies readonly (keyof PublicArticle)[];

/** The journal list plus each slug's page; a renamed article drops both slugs. */
export const articleTargets = (
    slugs: readonly string[],
): RevalidationRequest => {
    const unique = [...new Set(slugs)];
    return {
        tags: [JOURNAL_TAG, ...unique.map(articleTag)],
        paths: [JOURNAL_PATH, ...unique.map(articlePath)],
    };
};

const sameTime = (a: Date | null, b: Date | null): boolean =>
    (a?.getTime() ?? null) === (b?.getTime() ?? null);

/**
 * Both rows come from the database, so jsonb has normalised the body's key order
 * and a serialised comparison is exact.
 */
const publicContentChanged = (a: PublicArticle, b: PublicArticle): boolean =>
    PUBLIC_FIELDS.some((field) => a[field] !== b[field]) ||
    !sameTime(a.publishedAt, b.publishedAt) ||
    JSON.stringify(a.body) !== JSON.stringify(b.body);

/**
 * S-14: what a write must revalidate, or null when the public journal cannot
 * have changed. `before` is null on create, `after` null on delete. A write
 * matters when the article was or is visible and its visibility or public
 * content moved.
 */
export const revalidationFor = (
    before: PublicArticle | null,
    after: PublicArticle | null,
    now: Date,
): RevalidationRequest | null => {
    const wasVisible = before !== null && isVisible(before, now);
    const nowVisible = after !== null && isVisible(after, now);
    if (!wasVisible && !nowVisible) return null;
    if (
        wasVisible &&
        nowVisible &&
        before !== null &&
        after !== null &&
        !publicContentChanged(before, after)
    )
        return null;
    return articleTargets(
        [before, after].flatMap((row) => (row ? [row.slug] : [])),
    );
};
