import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { HttpStatus } from '@nestjs/common';
import request, { type Response } from 'supertest';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import {
    ArticleCategory,
    ArticleStatus,
} from '../../generated/prisma/enums.js';
import { PrismaService } from '../../src/common/database/prisma.service.js';
import {
    ACCESS_COOKIE,
    ADMIN_AUTH_ROUTE,
} from '../../src/common/enums/auth.js';
import { CACHE_CLASSES } from '../../src/common/enums/cache.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import type { ErrorEnvelope } from '../../src/common/errors/app.exception.js';
import { PasswordUtil } from '../../src/lib/password.js';
import type {
    AdminArticleDto,
    ArticleDto,
    ArticlePageDto,
} from '../../src/modules/core/journal/dto/index.js';
import { JournalRevalidationService } from '../../src/modules/core/journal/journal-revalidation.service.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import { startSeededPostgres } from './seeded-postgres.js';

const SECRET = 'correct-horse-battery';
const HOOK_SECRET = 'revalidate-secret';
const ORIGIN = 'http://localhost:3000';
const CDN = 'cdn.avero.example';
const API = `/${API_PREFIX}`;
const DAY = 86_400_000;
const daysFromNow = (days: number) => new Date(Date.now() + days * DAY);

const dataOf = <T>(res: Response) => (res.body as { data: T }).data;
const errorOf = (res: Response) => (res.body as ErrorEnvelope).error;

interface HookCall {
    authorization?: string;
    body: { tags: string[]; paths: string[] };
}

/** I-08 stand-in: records each call and answers with `status`. */
const startHook = async () => {
    const calls: HookCall[] = [];
    const state = { status: 200 };
    const read = (req: IncomingMessage) =>
        new Promise<string>((resolve) => {
            let raw = '';
            req.on('data', (chunk: Buffer) => (raw += chunk.toString()));
            req.on('end', () => resolve(raw));
        });
    const server: Server = createServer((req, res) => {
        void read(req).then((raw) => {
            calls.push({
                authorization: req.headers.authorization,
                body: JSON.parse(raw) as HookCall['body'],
            });
            res.writeHead(state.status).end();
        });
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const { port } = server.address() as AddressInfo;
    return { calls, state, server, url: `http://127.0.0.1:${port}/revalidate` };
};

describe('Journal: E-06, E-07, E-21–E-25, revalidation (integration)', () => {
    let pg: StartedPostgreSqlContainer;
    let ctx: TestAppContext;
    let prisma: PrismaService;
    let hook: Awaited<ReturnType<typeof startHook>>;
    let adminId: string;
    let access: string;

    const publicGet = (path: string) =>
        request(ctx.httpServer).get(`${API}/articles${path}`);
    const admin = (method: 'get' | 'post' | 'patch' | 'delete', path = '') =>
        request(ctx.httpServer)
            [method](`${API}/admin/articles${path}`)
            .set('Origin', ORIGIN)
            .set('Cookie', `${ACCESS_COOKIE}=${access}`);
    const insert = (
        slug: string,
        status: ArticleStatus,
        publishedAt: Date | null,
        extra: object = {},
    ) =>
        prisma.article.create({
            data: {
                slug,
                title: `Title ${slug}`,
                excerpt: `Excerpt ${slug}`,
                category: ArticleCategory.design,
                coverImageUrl: `https://${CDN}/${slug}.jpg`,
                authorName: 'Lena',
                body: { type: 'doc', content: [] },
                status,
                publishedAt,
                createdById: adminId,
                updatedById: adminId,
                ...extra,
            },
        });
    const newArticle = (slug: string, extra: object = {}) => ({
        slug,
        title: `Title ${slug}`,
        excerpt: `Excerpt ${slug}`,
        category: 'engineering',
        coverImageUrl: `https://${CDN}/${slug}.jpg`,
        authorName: 'Lena',
        body: {
            type: 'doc',
            content: [
                {
                    type: 'image',
                    attrs: {
                        src: `https://${CDN}/a.jpg`,
                        alt: 'GT',
                        fullBleed: true,
                    },
                },
            ],
        },
        ...extra,
    });

    beforeAll(async () => {
        hook = await startHook();
        let databaseUrl: string;
        ({ container: pg, databaseUrl } = await startSeededPostgres());
        ctx = await bootTestApp({
            inMemory: false,
            env: {
                DATABASE_URL: databaseUrl,
                CDN_HOST: CDN,
                REVALIDATE_URL: hook.url,
                REVALIDATE_SECRET: HOOK_SECRET,
            },
        });
        prisma = ctx.app.get(PrismaService);
        adminId = (
            await prisma.adminUser.create({
                data: {
                    email: 'editor@example.com',
                    name: 'Editor',
                    passwordHash: await PasswordUtil.hash(SECRET),
                },
            })
        ).id;
        const res = await request(ctx.httpServer)
            .post(`${API}/${ADMIN_AUTH_ROUTE}/login`)
            .set('Origin', ORIGIN)
            .send({ email: 'editor@example.com', password: SECRET })
            .expect(HttpStatus.OK);
        const cookies = res.headers['set-cookie'] as unknown as string[];
        const line = cookies.find((c) => c.startsWith(`${ACCESS_COOKIE}=`));
        access = (line ?? '').slice(ACCESS_COOKIE.length + 1).split(';')[0];
    });

    afterAll(async () => {
        await ctx?.close();
        await pg?.stop();
        await new Promise((resolve) => hook?.server.close(resolve));
    });

    beforeEach(() => {
        hook.calls.length = 0;
        hook.state.status = 200;
    });

    it('serves the three seeded articles through E-06 and E-07', async () => {
        const page = dataOf<ArticlePageDto>(
            await publicGet('').expect(HttpStatus.OK),
        );
        expect(page.items).toHaveLength(3);
        for (const { slug } of page.items) {
            const article = dataOf<ArticleDto>(
                await publicGet(`/${slug}`).expect(HttpStatus.OK),
            );
            expect(article.body).toMatchObject({ type: 'doc' });
        }
        await prisma.article.deleteMany();
    });

    describe('visibility, paging and caching', () => {
        beforeAll(async () => {
            await insert('a-draft', ArticleStatus.draft, daysFromNow(-5));
            await insert('a-future', ArticleStatus.scheduled, daysFromNow(5));
            await insert('a-due', ArticleStatus.scheduled, daysFromNow(-1));
            await insert(
                'a-published',
                ArticleStatus.published,
                daysFromNow(-3),
                {
                    category: ArticleCategory.engineering,
                    metaTitle: 'Custom title',
                },
            );
            await insert('a-older', ArticleStatus.published, daysFromNow(-4));
        });
        afterAll(() => prisma.article.deleteMany());

        it('Q-RE-24: E-06 lists due-scheduled and published, newest first', async () => {
            const page = dataOf<ArticlePageDto>(
                await publicGet('').expect(HttpStatus.OK),
            );
            expect(page.items.map((item) => item.slug)).toEqual([
                'a-due',
                'a-published',
                'a-older',
            ]);
            expect(page.nextCursor).toBeNull();
        });

        it('Q-RE-24: E-07 follows the same predicate', async () => {
            for (const slug of ['a-due', 'a-published'])
                await publicGet(`/${slug}`).expect(HttpStatus.OK);
            for (const slug of ['a-draft', 'a-future'])
                await publicGet(`/${slug}`).expect(HttpStatus.NOT_FOUND);
        });

        it('Q-ER-06: a draft and a missing slug get identical 404s', async () => {
            const draft = await publicGet('/a-draft');
            const missing = await publicGet('/no-such-article');
            expect(draft.status).toBe(HttpStatus.NOT_FOUND);
            expect(errorOf(draft)).toEqual(errorOf(missing));
            expect(errorOf(draft).code).toBe(ErrorCode.ARTICLE_NOT_FOUND);
        });

        it('walks the list one page at a time with signed cursors', async () => {
            const slugs: string[] = [];
            let cursor: string | null | undefined;
            do {
                const page = dataOf<ArticlePageDto>(
                    await publicGet('')
                        .query({ limit: 1, ...(cursor && { cursor }) })
                        .expect(HttpStatus.OK),
                );
                slugs.push(...page.items.map((item) => item.slug));
                cursor = page.nextCursor;
            } while (cursor);
            expect(slugs).toEqual(['a-due', 'a-published', 'a-older']);
        });

        it('filters by category', async () => {
            const page = dataOf<ArticlePageDto>(
                await publicGet('')
                    .query({ category: 'engineering' })
                    .expect(HttpStatus.OK),
            );
            expect(page.items.map((item) => item.slug)).toEqual([
                'a-published',
            ]);
        });

        it('E-07 resolves SEO with the BR-29 fallbacks', async () => {
            const custom = dataOf<ArticleDto>(await publicGet('/a-published'));
            const fallback = dataOf<ArticleDto>(await publicGet('/a-older'));
            expect(custom.seo.metaTitle).toBe('Custom title');
            expect(fallback.seo).toEqual({
                metaTitle: 'Title a-older · AVERO',
                metaDescription: 'Excerpt a-older',
                ogImageUrl: `https://${CDN}/a-older.jpg`,
            });
        });

        it('Q-CA-01 / Q-CA-02: journal cache class, ETag and 304', async () => {
            for (const path of ['', '/a-published']) {
                const first = await publicGet(path).expect(HttpStatus.OK);
                expect(first.headers['cache-control']).toBe(
                    CACHE_CLASSES.journal,
                );
                const etag = first.headers.etag;
                expect(etag).toMatch(/^W\//);
                const again = await publicGet(path).set('If-None-Match', etag);
                expect(again.status).toBe(HttpStatus.NOT_MODIFIED);
                expect(again.text).toBe('');
            }
        });

        it('E-21 includes drafts and filters by status', async () => {
            const all = dataOf<ArticlePageDto>(
                await admin('get').expect(HttpStatus.OK),
            );
            expect(all.items).toHaveLength(5);
            const drafts = dataOf<ArticlePageDto>(
                await admin('get').query({ status: 'draft' }),
            );
            expect(drafts.items.map((item) => item.slug)).toEqual(['a-draft']);
        });
    });

    describe('E-23 to E-25 with revalidation (S-14)', () => {
        afterAll(() => prisma.article.deleteMany());

        it('E-23 publishes, revalidates, and records it without moving updatedAt (ruling 4)', async () => {
            const res = await admin('post')
                .send(newArticle('fresh', { status: 'published' }))
                .expect(HttpStatus.CREATED);
            const created = dataOf<AdminArticleDto>(res);
            expect(created).toMatchObject({
                slug: 'fresh',
                status: 'published',
                createdById: adminId,
            });
            expect(hook.calls).toEqual([
                {
                    authorization: `Bearer ${HOOK_SECRET}`,
                    body: {
                        tags: ['journal', 'article:fresh'],
                        paths: ['/journal', '/journal/fresh'],
                    },
                },
            ]);
            const stored = await prisma.article.findUniqueOrThrow({
                where: { id: created.id },
            });
            expect(stored.revalidatedAt).not.toBeNull();
            expect(stored.updatedAt.toISOString()).toBe(created.updatedAt);
        });

        it('E-23 creates a draft without calling the frontend', async () => {
            await admin('post')
                .send(newArticle('quiet'))
                .expect(HttpStatus.CREATED);
            expect(hook.calls).toEqual([]);
        });

        it('E-23 maps a taken slug to 409 SLUG_TAKEN', async () => {
            const res = await admin('post').send(newArticle('fresh'));
            expect(res.status).toBe(HttpStatus.CONFLICT);
            expect(errorOf(res).code).toBe(ErrorCode.SLUG_TAKEN);
        });

        it('E-24 locks on expectedUpdatedAt', async () => {
            const current = await prisma.article.findUniqueOrThrow({
                where: { slug: 'quiet' },
            });
            const ok = await admin('patch', `/${current.id}`)
                .send({ title: 'Edited', expectedUpdatedAt: current.updatedAt })
                .expect(HttpStatus.OK);
            expect(dataOf<AdminArticleDto>(ok).title).toBe('Edited');

            const stale = await admin('patch', `/${current.id}`).send({
                title: 'Again',
                expectedUpdatedAt: current.updatedAt,
            });
            expect(stale.status).toBe(HttpStatus.CONFLICT);
            expect(errorOf(stale).code).toBe(ErrorCode.CONFLICT);
        });

        it('E-24 renaming a visible article revalidates both slugs', async () => {
            const current = await prisma.article.findUniqueOrThrow({
                where: { slug: 'fresh' },
            });
            await admin('patch', `/${current.id}`)
                .send({ slug: 'fresh-2', expectedUpdatedAt: current.updatedAt })
                .expect(HttpStatus.OK);
            expect(hook.calls[0].body.tags).toEqual([
                'journal',
                'article:fresh',
                'article:fresh-2',
            ]);
        });

        it('E-24 refuses published → scheduled with 422', async () => {
            const current = await prisma.article.findUniqueOrThrow({
                where: { slug: 'fresh-2' },
            });
            const res = await admin('patch', `/${current.id}`).send({
                status: 'scheduled',
                publishedAt: daysFromNow(3).toISOString(),
                expectedUpdatedAt: current.updatedAt,
            });
            expect(res.status).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
            expect(errorOf(res).code).toBe(ErrorCode.INVALID_STATUS_TRANSITION);
        });

        it('E-25 deletes with 204 and revalidates a visible article', async () => {
            const current = await prisma.article.findUniqueOrThrow({
                where: { slug: 'fresh-2' },
            });
            const res = await admin('delete', `/${current.id}`);
            expect(res.status).toBe(HttpStatus.NO_CONTENT);
            expect(res.text).toBe('');
            expect(hook.calls[0].body.tags).toContain('article:fresh-2');
            await admin('get', `/${current.id}`).expect(HttpStatus.NOT_FOUND);
        });

        it('Q-CA-07: a failed webhook never fails the write; publishDue retries it', async () => {
            hook.state.status = 500;
            const res = await admin('post')
                .send(newArticle('flaky', { status: 'published' }))
                .expect(HttpStatus.CREATED);
            const created = dataOf<AdminArticleDto>(res);
            expect(created.revalidatedAt).toBeNull();
            expect(hook.calls).toHaveLength(2); // one retry

            await insert('was-due', ArticleStatus.scheduled, daysFromNow(-1));
            hook.state.status = 200;
            hook.calls.length = 0;
            const result = await ctx.app
                .get(JournalRevalidationService)
                .publishDue(new Date());
            expect(result).toEqual({ published: 1, revalidated: 2, failed: 0 });
            expect(hook.calls[0].body.tags).toEqual(
                expect.arrayContaining(['article:flaky', 'article:was-due']),
            );
            const flaky = await prisma.article.findUniqueOrThrow({
                where: { id: created.id },
            });
            expect(flaky.revalidatedAt).not.toBeNull();
            expect(flaky.updatedAt.toISOString()).toBe(created.updatedAt);

            const rerun = await ctx.app
                .get(JournalRevalidationService)
                .publishDue(new Date());
            expect(rerun).toEqual({ published: 0, revalidated: 0, failed: 0 });
        });
    });
});
