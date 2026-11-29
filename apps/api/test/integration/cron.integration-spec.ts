import { createHash } from 'node:crypto';
import { HttpStatus } from '@nestjs/common';
import request, { type Response } from 'supertest';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import {
    ArticleCategory,
    ArticleStatus,
    EnquiryType,
} from '../../generated/prisma/enums.js';
import { PrismaService } from '../../src/common/database/prisma.service.js';
import { NO_STORE } from '../../src/common/enums/cache.js';
import {
    CRON_PUBLISH_PATH,
    CRON_RETENTION_PATH,
    CRON_ROUTE,
    ENQUIRY_RETENTION_MS,
    RETENTION_BATCH_SIZE,
    SESSION_RETENTION_MS,
} from '../../src/common/enums/jobs.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import { startSeededPostgres } from './seeded-postgres.js';

const SECRET = 'cron-secret-0123456789';
const DAY_MS = 24 * 60 * 60 * 1000;
/** More than two full batches, so E-37 loops (S-10). */
const OLD_ENQUIRIES = 2 * RETENTION_BATCH_SIZE + 203;

const dataOf = <T>(res: Response) => (res.body as { data: T }).data;
const ago = (ms: number) => new Date(Date.now() - ms);

describe('Cron jobs against Postgres: E-37 retention, E-38 publishing (integration)', () => {
    let pgContainer: StartedPostgreSqlContainer;
    let ctx: TestAppContext;
    let prisma: PrismaService;
    let adminId: string;

    const cron = (path: string) =>
        request(ctx.httpServer)
            .get(`/${API_PREFIX}/${CRON_ROUTE}/${path}`)
            .set('Authorization', `Bearer ${SECRET}`)
            .expect(HttpStatus.OK);

    const enquiry = (createdAt: Date, i: number) => ({
        type: EnquiryType.general,
        name: `Visitor ${i}`,
        email: `visitor${i}@example.com`,
        message: 'Tell me more.',
        consent: true,
        consentAt: createdAt,
        createdAt,
    });

    const session = (
        tag: string,
        dates: { expiresAt: Date; absoluteExpiresAt?: Date; revokedAt?: Date },
    ) =>
        prisma.adminSession.create({
            data: {
                adminId,
                refreshTokenHash: createHash('sha256')
                    .update(tag)
                    .digest('hex'),
                expiresAt: dates.expiresAt,
                absoluteExpiresAt: dates.absoluteExpiresAt ?? dates.expiresAt,
                revokedAt: dates.revokedAt ?? null,
                userAgent: tag,
            },
        });

    beforeAll(async () => {
        let databaseUrl: string;
        ({ container: pgContainer, databaseUrl } = await startSeededPostgres());
        ctx = await bootTestApp({
            inMemory: false,
            env: { DATABASE_URL: databaseUrl, CRON_SECRET: SECRET },
        });
        prisma = ctx.app.get(PrismaService);
        const admin = await prisma.adminUser.create({
            data: { email: 'ops@example.com', name: 'Ops', passwordHash: 'x' },
        });
        adminId = admin.id;
    });

    afterAll(async () => {
        await ctx?.close();
        await pgContainer?.stop();
    });

    describe('E-37 enquiry retention (S-10, I-06)', () => {
        beforeAll(async () => {
            const old = ago(ENQUIRY_RETENTION_MS + DAY_MS);
            await prisma.enquiry.createMany({
                data: Array.from({ length: OLD_ENQUIRIES }, (_, i) =>
                    enquiry(old, i),
                ),
            });
            const recent = await prisma.enquiry.create({
                data: enquiry(ago(ENQUIRY_RETENTION_MS - DAY_MS), -1),
            });
            const doomed = await prisma.enquiry.findFirstOrThrow({
                where: { createdAt: old },
            });
            await prisma.enquiryNote.createMany({
                data: [doomed.id, recent.id].map((enquiryId) => ({
                    enquiryId,
                    authorId: adminId,
                    body: 'Called back.',
                })),
            });

            const longAgo = ago(SESSION_RETENTION_MS + DAY_MS);
            const lately = ago(SESSION_RETENTION_MS - DAY_MS);
            const future = new Date(Date.now() + DAY_MS);
            await session('expired-long-ago', { expiresAt: longAgo });
            await session('capped-long-ago', {
                expiresAt: future,
                absoluteExpiresAt: longAgo,
            });
            await session('revoked-long-ago', {
                expiresAt: future,
                revokedAt: longAgo,
            });
            await session('expired-lately', { expiresAt: lately });
            await session('revoked-lately', {
                expiresAt: future,
                revokedAt: lately,
            });
            await session('active', { expiresAt: future });
        });

        it('deletes enquiries past 90 days in batches, their notes, and sessions ended over 30 days ago', async () => {
            const res = await cron(CRON_RETENTION_PATH);
            expect(dataOf(res)).toEqual({
                deletedEnquiries: OLD_ENQUIRIES,
                deletedSessions: 3,
            });
            expect(res.headers['cache-control']).toBe(NO_STORE);

            await expect(prisma.enquiry.count()).resolves.toBe(1);
            await expect(prisma.enquiryNote.count()).resolves.toBe(1);
            const left = await prisma.adminSession.findMany({
                select: { userAgent: true },
                orderBy: { userAgent: 'asc' },
            });
            expect(left.map((s) => s.userAgent)).toEqual([
                'active',
                'expired-lately',
                'revoked-lately',
            ]);
        });

        it('is idempotent: a second run deletes nothing (Q-RL-05)', async () => {
            const res = await cron(CRON_RETENTION_PATH);
            expect(dataOf(res)).toEqual({
                deletedEnquiries: 0,
                deletedSessions: 0,
            });
            await expect(prisma.enquiry.count()).resolves.toBe(1);
            await expect(prisma.adminSession.count()).resolves.toBe(3);
        });
    });

    describe('E-38 scheduled publishing (S-12, I-07)', () => {
        it('publishes a due scheduled article once; a second run publishes nothing (Q-RL-05)', async () => {
            const due = await prisma.article.create({
                data: {
                    slug: 'due-now',
                    title: 'Due now',
                    excerpt: 'Due now',
                    category: ArticleCategory.design,
                    coverImageUrl: 'https://cdn.avero.example/due-now.jpg',
                    authorName: 'Lena',
                    body: { type: 'doc', content: [] },
                    status: ArticleStatus.scheduled,
                    publishedAt: ago(60_000),
                    createdById: adminId,
                    updatedById: adminId,
                },
            });

            const first = await cron(CRON_PUBLISH_PATH);
            expect(dataOf(first)).toMatchObject({ published: 1 });
            await expect(
                prisma.article.findUniqueOrThrow({ where: { id: due.id } }),
            ).resolves.toMatchObject({ status: ArticleStatus.published });

            const second = await cron(CRON_PUBLISH_PATH);
            expect(dataOf(second)).toMatchObject({ published: 0 });
            expect(Object.keys(dataOf<object>(second)).sort()).toEqual([
                'failed',
                'published',
                'revalidated',
            ]);
        });
    });
});
