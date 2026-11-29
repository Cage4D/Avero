import {
    articleTargets,
    revalidationFor,
    type PublicArticle,
} from './article-revalidation.js';

const NOW = new Date('2027-03-01T08:00:00.000Z');
const PAST = new Date('2027-02-01T08:00:00.000Z');
const FUTURE = new Date('2027-04-01T08:00:00.000Z');

const article = (overrides: Partial<PublicArticle> = {}): PublicArticle => ({
    slug: 'drawing-the-gt',
    title: 'Drawing the GT',
    excerpt: 'How the line came to be.',
    category: 'design',
    coverImageUrl: 'https://cdn.avero.example/cover.jpg',
    authorName: 'Lena Vogt',
    body: { type: 'doc', content: [] },
    metaTitle: null,
    metaDescription: null,
    ogImageUrl: null,
    status: 'published',
    publishedAt: PAST,
    ...overrides,
});

const targets = (...slugs: string[]) => articleTargets(slugs);

describe('articleTargets (I-08 payload)', () => {
    it('names the list and each distinct slug once', () => {
        expect(articleTargets(['a', 'b', 'a'])).toEqual({
            tags: ['journal', 'article:a', 'article:b'],
            paths: ['/journal', '/journal/a', '/journal/b'],
        });
    });
});

describe('revalidationFor (S-14)', () => {
    it('revalidates a create only when the article is visible', () => {
        expect(revalidationFor(null, article(), NOW)).toEqual(
            targets('drawing-the-gt'),
        );
        expect(
            revalidationFor(null, article({ status: 'draft' }), NOW),
        ).toBeNull();
        expect(
            revalidationFor(
                null,
                article({ status: 'scheduled', publishedAt: FUTURE }),
                NOW,
            ),
        ).toBeNull();
    });

    it('revalidates a delete only when the article was visible', () => {
        expect(revalidationFor(article(), null, NOW)).toEqual(
            targets('drawing-the-gt'),
        );
        expect(
            revalidationFor(article({ status: 'draft' }), null, NOW),
        ).toBeNull();
    });

    it('ignores edits to hidden articles', () => {
        const draft = article({ status: 'draft' });
        expect(
            revalidationFor(draft, { ...draft, title: 'New' }, NOW),
        ).toBeNull();
    });

    it('revalidates publishing and unpublishing', () => {
        const draft = article({ status: 'draft' });
        expect(revalidationFor(draft, article(), NOW)).toEqual(
            targets('drawing-the-gt'),
        );
        expect(revalidationFor(article(), draft, NOW)).toEqual(
            targets('drawing-the-gt'),
        );
    });

    it('skips a visible article whose public content did not change', () => {
        expect(
            revalidationFor(
                article(),
                article({ body: { type: 'doc', content: [] } }),
                NOW,
            ),
        ).toBeNull();
    });

    it.each<[string, Partial<PublicArticle>]>([
        ['title', { title: 'Redrawn' }],
        ['excerpt', { excerpt: 'New' }],
        ['category', { category: 'engineering' }],
        ['cover', { coverImageUrl: 'https://cdn.avero.example/b.jpg' }],
        ['author', { authorName: 'Someone' }],
        ['SEO title', { metaTitle: 'Custom' }],
        ['SEO description', { metaDescription: 'Custom' }],
        ['OG image', { ogImageUrl: 'https://cdn.avero.example/og.jpg' }],
        ['date', { publishedAt: new Date('2027-01-01T00:00:00.000Z') }],
        ['body', { body: { type: 'doc', content: [{ type: 'paragraph' }] } }],
    ])('revalidates a visible article when its %s changes', (_, change) => {
        expect(revalidationFor(article(), article(change), NOW)).toEqual(
            targets('drawing-the-gt'),
        );
    });

    it('drops both slugs when a visible article is renamed', () => {
        expect(
            revalidationFor(article(), article({ slug: 'the-gt-line' }), NOW),
        ).toEqual(targets('drawing-the-gt', 'the-gt-line'));
    });
});
