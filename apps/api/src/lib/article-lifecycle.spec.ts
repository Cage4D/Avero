import {
    INVALID_ARTICLE_TRANSITION,
    PUBLISHED_NEEDS_PAST_DATE,
    SCHEDULED_NEEDS_FUTURE_DATE,
} from '../common/enums/journal.js';
import { nextArticleState } from './article-lifecycle.js';

const NOW = new Date('2027-03-01T08:00:00.000Z');
const PAST = new Date('2027-02-01T08:00:00.000Z');
const FUTURE = new Date('2027-04-01T08:00:00.000Z');

const ok = (status: string, publishedAt: Date | null) => ({
    ok: true,
    state: { status, publishedAt },
});
const refused = (message: string) => ({ ok: false, message });

describe('article lifecycle: create', () => {
    it('defaults to draft and keeps any date', () => {
        expect(nextArticleState(null, {}, NOW)).toEqual(ok('draft', null));
        expect(nextArticleState(null, { publishedAt: FUTURE }, NOW)).toEqual(
            ok('draft', FUTURE),
        );
    });

    it('schedules only into the future (ruling 3)', () => {
        expect(
            nextArticleState(
                null,
                { status: 'scheduled', publishedAt: FUTURE },
                NOW,
            ),
        ).toEqual(ok('scheduled', FUTURE));
        expect(
            nextArticleState(
                null,
                { status: 'scheduled', publishedAt: PAST },
                NOW,
            ),
        ).toEqual(refused(SCHEDULED_NEEDS_FUTURE_DATE));
        expect(nextArticleState(null, { status: 'scheduled' }, NOW)).toEqual(
            refused(SCHEDULED_NEEDS_FUTURE_DATE),
        );
    });

    it('publishes now by default, keeps a past date, refuses a future one', () => {
        expect(nextArticleState(null, { status: 'published' }, NOW)).toEqual(
            ok('published', NOW),
        );
        expect(
            nextArticleState(
                null,
                { status: 'published', publishedAt: PAST },
                NOW,
            ),
        ).toEqual(ok('published', PAST));
        expect(
            nextArticleState(
                null,
                { status: 'published', publishedAt: FUTURE },
                NOW,
            ),
        ).toEqual(refused(PUBLISHED_NEEDS_PAST_DATE));
    });
});

describe('article lifecycle: update', () => {
    const draft = { status: 'draft' as const, publishedAt: null };
    const scheduled = { status: 'scheduled' as const, publishedAt: FUTURE };
    const published = { status: 'published' as const, publishedAt: PAST };

    it('draft → scheduled needs a future date', () => {
        expect(
            nextArticleState(
                draft,
                { status: 'scheduled', publishedAt: FUTURE },
                NOW,
            ),
        ).toEqual(ok('scheduled', FUTURE));
        expect(nextArticleState(draft, { status: 'scheduled' }, NOW)).toEqual(
            refused(SCHEDULED_NEEDS_FUTURE_DATE),
        );
    });

    it('draft or scheduled → published', () => {
        expect(nextArticleState(draft, { status: 'published' }, NOW)).toEqual(
            ok('published', NOW),
        );
        expect(
            nextArticleState(
                scheduled,
                { status: 'published', publishedAt: null },
                NOW,
            ),
        ).toEqual(ok('published', NOW));
    });

    it('unpublishing to draft keeps publishedAt (ruling 7)', () => {
        expect(nextArticleState(published, { status: 'draft' }, NOW)).toEqual(
            ok('draft', PAST),
        );
        expect(nextArticleState(scheduled, { status: 'draft' }, NOW)).toEqual(
            ok('draft', FUTURE),
        );
    });

    it('refuses published → scheduled (ruling 3)', () => {
        expect(
            nextArticleState(
                published,
                { status: 'scheduled', publishedAt: FUTURE },
                NOW,
            ),
        ).toEqual(refused(INVALID_ARTICLE_TRANSITION));
    });

    it('keeps a due scheduled article editable until it is re-dated', () => {
        const due = { status: 'scheduled' as const, publishedAt: PAST };

        expect(nextArticleState(due, {}, NOW)).toEqual(ok('scheduled', PAST));
        expect(nextArticleState(due, { publishedAt: PAST }, NOW)).toEqual(
            refused(SCHEDULED_NEEDS_FUTURE_DATE),
        );
    });

    it('refuses moving a published date into the future', () => {
        expect(
            nextArticleState(published, { publishedAt: FUTURE }, NOW),
        ).toEqual(refused(PUBLISHED_NEEDS_PAST_DATE));
        expect(nextArticleState(published, {}, NOW)).toEqual(
            ok('published', PAST),
        );
    });
});
