import {
    ARTICLE_TRANSITIONS,
    INVALID_ARTICLE_TRANSITION,
    PUBLISHED_NEEDS_PAST_DATE,
    SCHEDULED_NEEDS_FUTURE_DATE,
    type ArticleStatusValue,
} from '../common/enums/journal.js';

export interface ArticleState {
    status: ArticleStatusValue;
    publishedAt: Date | null;
}

/** What the admin asked for; an absent field keeps the stored value. */
export interface RequestedState {
    status?: ArticleStatusValue;
    publishedAt?: Date | null;
}

export type LifecycleOutcome =
    { ok: true; state: ArticleState } | { ok: false; message: string };

const refuse = (message: string): LifecycleOutcome => ({ ok: false, message });

/**
 * Phase 3 Article lifecycle with rulings 3 and 7. `current` is null on create.
 * - draft keeps whatever publishedAt it has (ruling 7);
 * - scheduled needs a future publishedAt whenever it is entered or re-dated, so an
 *   untouched scheduled article that is already due stays editable;
 * - published defaults publishedAt to now and refuses a future one;
 * - published → scheduled is not a lifecycle edge.
 */
export const nextArticleState = (
    current: ArticleState | null,
    requested: RequestedState,
    now: Date,
): LifecycleOutcome => {
    const status = requested.status ?? current?.status ?? 'draft';
    if (current && !ARTICLE_TRANSITIONS[current.status].includes(status))
        return refuse(INVALID_ARTICLE_TRANSITION);

    const publishedAt =
        requested.publishedAt === undefined
            ? (current?.publishedAt ?? null)
            : requested.publishedAt;
    const future =
        publishedAt !== null && publishedAt.getTime() > now.getTime();

    if (status === 'scheduled') {
        const redated =
            current?.status !== 'scheduled' ||
            requested.publishedAt !== undefined;
        if (redated && !future) return refuse(SCHEDULED_NEEDS_FUTURE_DATE);
        return { ok: true, state: { status, publishedAt } };
    }
    if (status === 'published') {
        if (future) return refuse(PUBLISHED_NEEDS_PAST_DATE);
        return { ok: true, state: { status, publishedAt: publishedAt ?? now } };
    }
    return { ok: true, state: { status, publishedAt } };
};
