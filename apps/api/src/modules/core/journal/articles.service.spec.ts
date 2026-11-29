import type { ConfigService } from '@nestjs/config';
import { Prisma } from '../../../../generated/prisma/client.js';
import { ArticleCategory } from '../../../../generated/prisma/enums.js';
import { EtagContext } from '../../../common/cache/etag-context.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { AppException } from '../../../common/errors/app.exception.js';
import type { ArticleRepo } from '../../../common/repos/article.repo.js';
import { cursorKey, decodeCursor, encodeCursor } from '../../../lib/cursor.js';
import { AdminArticlesService } from './admin-articles.service.js';
import { ArticleCursor } from './article-cursor.js';
import { ArticlesService } from './articles.service.js';

const SECRET = 'test-private-key';
const NOW = new Date('2027-03-01T08:00:00.000Z');

/** The first argument of a mock's first call, typed for assertions. */
const firstArg = <T>(fn: jest.Mock): T => (fn.mock.calls[0] as [T])[0];

const row = (id: string, day: number, overrides: object = {}) => ({
    id,
    slug: `article-${id}`,
    title: `Article ${id}`,
    excerpt: `Excerpt ${id}`,
    category: ArticleCategory.design,
    coverImageUrl: `https://cdn.avero.example/${id}.jpg`,
    authorName: 'Lena',
    publishedAt: new Date(Date.UTC(2027, 1, day)),
    updatedAt: new Date(Date.UTC(2027, 1, day, 12)),
    body: { type: 'doc', content: [] },
    metaTitle: null,
    metaDescription: null,
    ogImageUrl: null,
    ...overrides,
});

const setup = () => {
    const repo = {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn(),
    };
    const cursor = new ArticleCursor({
        getOrThrow: () => SECRET,
    } as unknown as ConfigService);
    const etag = new EtagContext();
    const service = new ArticlesService(
        repo as unknown as ArticleRepo,
        cursor,
        etag,
        { now: () => NOW },
    );
    const admin = new AdminArticlesService(
        repo as unknown as ArticleRepo,
        cursor,
    );
    return { service, admin, repo };
};

/** Runs `fn` inside a request's ETag slot and returns the slot with the result. */
const inRequest = async <T>(fn: () => Promise<T>) => {
    const slot: { tag?: string } = {};
    const result = await EtagContext.run(slot, fn);
    return { result, tag: slot.tag };
};

describe('ArticlesService.list (E-06)', () => {
    it('pages limit + 1 rows into items and a signed cursor', async () => {
        const { service, repo } = setup();
        repo.findMany.mockResolvedValue([
            row('3', 3),
            row('2', 2),
            row('1', 1),
        ]);
        const { result, tag } = await inRequest(() =>
            service.list({ limit: 2 }),
        );
        expect(result.items.map((item) => item.slug)).toEqual([
            'article-3',
            'article-2',
        ]);
        expect(result.items[0]).not.toHaveProperty('id');
        expect(result.items[0]).not.toHaveProperty('updatedAt');
        expect(
            decodeCursor(result.nextCursor ?? '', cursorKey(SECRET)),
        ).toEqual({
            at: row('2', 2).publishedAt,
            id: '2',
        });
        expect(tag).toMatch(/^W\/"/);
        expect(firstArg<object>(repo.findMany)).toMatchObject({
            take: 3,
            orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        });
    });

    it('has no cursor on the last page', async () => {
        const { service, repo } = setup();
        repo.findMany.mockResolvedValue([row('1', 1)]);
        const { result } = await inRequest(() => service.list({ limit: 2 }));
        expect(result.nextCursor).toBeNull();
    });

    it('filters by category and continues after a cursor', async () => {
        const { service, repo } = setup();
        repo.findMany.mockResolvedValue([]);
        const after = { at: row('2', 2).publishedAt, id: '2' };
        await inRequest(() =>
            service.list({
                limit: 2,
                category: ArticleCategory.engineering,
                cursor: encodeCursor(after, cursorKey(SECRET)),
            }),
        );
        const [visible, category, keyset] = firstArg<{
            where: {
                AND: [Prisma.ArticleWhereInput, object, { OR: object[] }];
            };
        }>(repo.findMany).where.AND;
        expect(visible.publishedAt).toEqual({ not: null });
        expect(category).toEqual({ category: 'engineering' });
        expect(keyset.OR[0]).toEqual({ publishedAt: { lt: after.at } });
    });

    it('changes the ETag when the query changes', async () => {
        const { service, repo } = setup();
        repo.findMany.mockResolvedValue([row('1', 1)]);
        const a = await inRequest(() => service.list({ limit: 2 }));
        const b = await inRequest(() => service.list({ limit: 3 }));
        expect(a.tag).not.toEqual(b.tag);
    });

    it('rejects a tampered cursor as VALIDATION_FAILED', async () => {
        const { service } = setup();
        const forged = encodeCursor(
            { at: NOW, id: '1' },
            cursorKey('another-key'),
        );
        await expect(
            inRequest(() => service.list({ limit: 2, cursor: forged })),
        ).rejects.toMatchObject({ code: ErrorCode.VALIDATION_FAILED });
    });
});

describe('ArticlesService.findBySlug (E-07)', () => {
    it('applies the BR-29 SEO fallbacks', async () => {
        const { service, repo } = setup();
        repo.findFirst.mockResolvedValue(row('1', 1, { metaTitle: '  ' }));
        const { result, tag } = await inRequest(() =>
            service.findBySlug('article-1'),
        );
        expect(result.seo).toEqual({
            metaTitle: 'Article 1 · AVERO',
            metaDescription: 'Excerpt 1',
            ogImageUrl: 'https://cdn.avero.example/1.jpg',
        });
        expect(result).not.toHaveProperty('metaTitle');
        expect(tag).toMatch(/^W\/"/);
    });

    it('keeps SEO fields that are set', async () => {
        const { service, repo } = setup();
        const seo = {
            metaTitle: 'Custom',
            metaDescription: 'Custom description',
            ogImageUrl: 'https://cdn.avero.example/og.jpg',
        };
        repo.findFirst.mockResolvedValue(row('1', 1, seo));
        const { result } = await inRequest(() =>
            service.findBySlug('article-1'),
        );
        expect(result.seo).toEqual(seo);
    });

    it.each(['Bad_Slug', 'x'.repeat(97), '-lead'])(
        'is ARTICLE_NOT_FOUND for the malformed slug %j, without a query',
        async (slug) => {
            const { service, repo } = setup();
            await expect(
                inRequest(() => service.findBySlug(slug)),
            ).rejects.toMatchObject({ code: ErrorCode.ARTICLE_NOT_FOUND });
            expect(repo.findFirst).not.toHaveBeenCalled();
        },
    );

    it('is ARTICLE_NOT_FOUND when missing or hidden', async () => {
        const { service, repo } = setup();
        repo.findFirst.mockResolvedValue(null);
        const promise = inRequest(() => service.findBySlug('nope'));
        await expect(promise).rejects.toBeInstanceOf(AppException);
        await expect(promise).rejects.toMatchObject({
            code: ErrorCode.ARTICLE_NOT_FOUND,
        });
    });
});

describe('AdminArticlesService (E-21, E-22)', () => {
    it('pages by last edit and filters by status', async () => {
        const { admin, repo } = setup();
        repo.findMany.mockResolvedValue([row('2', 2), row('1', 1)]);
        const page = await admin.list({ limit: 1, status: 'draft' });
        expect(page.items).toHaveLength(1);
        expect(
            decodeCursor(page.nextCursor ?? '', cursorKey(SECRET)).at,
        ).toEqual(row('2', 2).updatedAt);
        expect(firstArg<object>(repo.findMany)).toMatchObject({
            where: { AND: [{ status: 'draft' }, {}, {}] },
            orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        });
    });

    it('is ARTICLE_NOT_FOUND for an unknown id', async () => {
        const { admin, repo } = setup();
        repo.findUnique.mockResolvedValue(null);
        await expect(admin.get('x')).rejects.toMatchObject({
            code: ErrorCode.ARTICLE_NOT_FOUND,
        });
    });

    it('returns the stored article', async () => {
        const { admin, repo } = setup();
        repo.findUnique.mockResolvedValue(row('1', 1));
        await expect(admin.get('1')).resolves.toEqual(row('1', 1));
    });
});
