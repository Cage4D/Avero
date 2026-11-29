import { HttpStatus } from '@nestjs/common';
import request, { type Response } from 'supertest';
import {
    ACCESS_COOKIE,
    ADMIN_AUTH_ROUTE,
} from '../../src/common/enums/auth.js';
import { NO_STORE } from '../../src/common/enums/cache.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import type { ErrorEnvelope } from '../../src/common/errors/app.exception.js';
import { PasswordUtil } from '../../src/lib/password.js';
import { cursorKey, encodeCursor } from '../../src/lib/cursor.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';

const SECRET = 'correct-horse-battery';
const ORIGIN = 'http://localhost:3000';
const CDN = 'cdn.avero.example';
const API = `/${API_PREFIX}`;
const ID = 'cm5x0k2l40000abcd1234efgh';
/** App boot plus RSA keygen and one cost-12 bcrypt hash. */
const BOOT_TIMEOUT_MS = 30_000;

const VALID = {
    slug: 'drawing-the-gt',
    title: 'Drawing the GT',
    excerpt: 'How the line came to be.',
    category: 'design',
    coverImageUrl: `https://${CDN}/journal/cover.jpg`,
    authorName: 'Lena Vogt',
    body: { type: 'doc', content: [] },
};

const errorOf = (res: Response) => (res.body as ErrorEnvelope).error;
const fieldsOf = (res: Response) =>
    (errorOf(res).details as { fields: { path: string; rule: string }[] })
        .fields;

/**
 * Database-free: every case is decided before the journal reads a row. Paging,
 * visibility, ETags and CRUD run against Postgres in journal.integration-spec.
 */
describe('Journal request handling (e2e)', () => {
    let ctx: TestAppContext;
    let access: string;

    const write = (method: 'post' | 'patch' | 'delete', path: string) =>
        request(ctx.httpServer)
            [method](`${API}/admin/articles${path}`)
            .set('Origin', ORIGIN)
            .set('Cookie', `${ACCESS_COOKIE}=${access}`);

    beforeAll(async () => {
        ctx = await bootTestApp({ inMemory: true, env: { CDN_HOST: CDN } });
        ctx.adminRepo!.seed({
            name: 'Editor',
            email: 'editor@example.com',
            passwordHash: await PasswordUtil.hash(SECRET),
        });
        const res = await request(ctx.httpServer)
            .post(`${API}/${ADMIN_AUTH_ROUTE}/login`)
            .set('Origin', ORIGIN)
            .send({ email: 'editor@example.com', password: SECRET })
            .expect(HttpStatus.OK);
        const cookies = res.headers['set-cookie'] as unknown as string[];
        access = cookies
            .find((line) => line.startsWith(`${ACCESS_COOKIE}=`))!
            .split(';')[0]
            .slice(ACCESS_COOKIE.length + 1);
    }, BOOT_TIMEOUT_MS);
    afterAll(() => ctx.close());

    describe('E-06, E-07 (public)', () => {
        it.each([
            ['an unknown category', { category: 'racing' }],
            ['limit 0', { limit: 0 }],
            ['limit over the maximum', { limit: 101 }],
            ['an unknown parameter', { status: 'draft' }],
        ])('E-06 rejects %s with 400 VALIDATION_FAILED', async (_, query) => {
            const res = await request(ctx.httpServer)
                .get(`${API}/articles`)
                .query(query);
            expect(res.status).toBe(HttpStatus.BAD_REQUEST);
            expect(errorOf(res).code).toBe(ErrorCode.VALIDATION_FAILED);
            expect(res.headers['cache-control']).toBe(NO_STORE);
        });

        it('E-06 rejects a cursor signed with another key', async () => {
            const forged = encodeCursor(
                { at: new Date(), id: ID },
                cursorKey('not-the-server-key'),
            );
            const res = await request(ctx.httpServer)
                .get(`${API}/articles`)
                .query({ cursor: forged });
            expect(res.status).toBe(HttpStatus.BAD_REQUEST);
            expect(fieldsOf(res)).toEqual([
                expect.objectContaining({ path: 'cursor', rule: 'isCursor' }),
            ]);
        });

        it.each(['Bad_Slug', 'UPPER', 'a'.repeat(97)])(
            'Q-ER-06: E-07 answers the malformed slug %j with the same 404',
            async (slug) => {
                const res = await request(ctx.httpServer).get(
                    `${API}/articles/${slug}`,
                );
                expect(res.status).toBe(HttpStatus.NOT_FOUND);
                expect(errorOf(res)).toEqual({
                    code: ErrorCode.ARTICLE_NOT_FOUND,
                    message: 'Article not found',
                });
                expect(res.headers.etag).toBeUndefined();
            },
        );
    });

    describe('E-21 to E-25 (admin)', () => {
        it.each([
            ['GET', () => request(ctx.httpServer).get(`${API}/admin/articles`)],
            [
                'POST',
                () =>
                    request(ctx.httpServer)
                        .post(`${API}/admin/articles`)
                        .set('Origin', ORIGIN)
                        .send(VALID),
            ],
        ])('%s without a session is 401 UNAUTHORIZED', async (_, call) => {
            const res = await call();
            expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
            expect(errorOf(res).code).toBe(ErrorCode.UNAUTHORIZED);
        });

        it.each([
            ['a foreign Origin', 'https://evil.example'],
            ['no Origin', undefined],
        ])('a cookie write with %s is 403 FORBIDDEN', async (_, origin) => {
            const call = request(ctx.httpServer)
                .post(`${API}/admin/articles`)
                .set('Cookie', `${ACCESS_COOKIE}=${access}`);
            const res = await (origin ? call.set('Origin', origin) : call).send(
                VALID,
            );
            expect(res.status).toBe(HttpStatus.FORBIDDEN);
            expect(errorOf(res).code).toBe(ErrorCode.FORBIDDEN);
        });

        it.each([
            [
                'an unknown field (BR-41)',
                { ...VALID, featured: true },
                'featured',
            ],
            ['an uppercase slug', { ...VALID, slug: 'Drawing' }, 'slug'],
            ['a 97-character slug', { ...VALID, slug: 'a'.repeat(97) }, 'slug'],
            [
                'an http cover',
                { ...VALID, coverImageUrl: 'http://x.example/a.jpg' },
                'coverImageUrl',
            ],
            [
                'an off-CDN cover',
                { ...VALID, coverImageUrl: 'https://x.example/a.jpg' },
                'coverImageUrl',
            ],
            ['a loose date', { ...VALID, publishedAt: '2027' }, 'publishedAt'],
            [
                'a date without a time',
                { ...VALID, publishedAt: '2027-03-01' },
                'publishedAt',
            ],
            ['a numeric date', { ...VALID, publishedAt: 0 }, 'publishedAt'],
            ['an unknown status', { ...VALID, status: 'live' }, 'status'],
        ])('E-23 rejects %s with 400', async (_, body, path) => {
            const res = await write('post', '').send(body);
            expect(res.status).toBe(HttpStatus.BAD_REQUEST);
            expect(fieldsOf(res).map((field) => field.path)).toContain(path);
        });

        it('Q-IV-08: E-23 rejects unknown nodes and javascript: links', async () => {
            const res = await write('post', '').send({
                ...VALID,
                body: {
                    type: 'doc',
                    content: [
                        { type: 'iframe' },
                        {
                            type: 'paragraph',
                            content: [
                                {
                                    type: 'text',
                                    text: 'x',
                                    marks: [
                                        {
                                            type: 'link',
                                            attrs: {
                                                href: 'java\tscript:alert(1)',
                                            },
                                        },
                                    ],
                                },
                            ],
                        },
                    ],
                },
            });
            expect(res.status).toBe(HttpStatus.BAD_REQUEST);
            expect(fieldsOf(res).map((field) => field.rule)).toEqual([
                'allowedNode',
                'href',
            ]);
        });

        it('E-24 needs expectedUpdatedAt', async () => {
            const res = await write('patch', `/${ID}`).send({ title: 'New' });
            expect(res.status).toBe(HttpStatus.BAD_REQUEST);
            expect(fieldsOf(res).map((field) => field.path)).toContain(
                'expectedUpdatedAt',
            );
        });

        it('E-24 rejects null on a required field', async () => {
            const res = await write('patch', `/${ID}`).send({
                slug: null,
                expectedUpdatedAt: '2027-03-01T08:00:00.000Z',
            });
            expect(res.status).toBe(HttpStatus.BAD_REQUEST);
            expect(fieldsOf(res)).toEqual([
                expect.objectContaining({ path: 'slug', rule: 'isNotNull' }),
            ]);
        });

        it('a malformed id is 400 on E-22 and E-25', async () => {
            const get = await request(ctx.httpServer)
                .get(`${API}/admin/articles/NOT-AN-ID`)
                .set('Cookie', `${ACCESS_COOKIE}=${access}`);
            const del = await write('delete', '/NOT-AN-ID');
            expect([get.status, del.status]).toEqual([
                HttpStatus.BAD_REQUEST,
                HttpStatus.BAD_REQUEST,
            ]);
        });
    });
});
