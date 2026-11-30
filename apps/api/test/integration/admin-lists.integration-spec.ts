import { HttpStatus } from '@nestjs/common';
import request, { type Response } from 'supertest';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { ArticleCategory, EnquiryType } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../src/common/database/prisma.service.js';
import {
    ACCESS_COOKIE,
    ADMIN_AUTH_ROUTE,
} from '../../src/common/enums/auth.js';
import { PasswordUtil } from '../../src/lib/password.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import { selectCounter } from './query-count.js';
import { startSeededPostgres } from './seeded-postgres.js';

const SECRET = 'correct-horse-battery';
const ORIGIN = 'http://localhost:3000';
const API = `/${API_PREFIX}`;
const ROWS = 12;
const ONE = 1;
const ALL = 100;
/** Measured SELECTs per list request (auth, page, and counts); see the report. */
const MAX_SELECTS = 4;

type Page = { data: { items: unknown[] } };

/**
 * Q-PF-04: an admin list sends the same number of SELECTs for 1 row as for a
 * full page, so no query runs per item (no N+1), and stays within a small
 * bound.
 */
describe('Admin lists: query count (Q-PF-04, integration)', () => {
    let pgContainer: StartedPostgreSqlContainer;
    let ctx: TestAppContext;
    let prisma: PrismaService;
    let access: string;
    let selects: Awaited<ReturnType<typeof selectCounter>>;
    let trimId: string;

    const list = (path: string, limit: number) =>
        request(ctx.httpServer)
            .get(`${API}/${path}`)
            .query({ limit })
            .set('Cookie', `${ACCESS_COOKIE}=${access}`);

    const seedRows = async (adminId: string) => {
        const trim = await prisma.trim.findFirstOrThrow({
            select: { id: true, code: true },
        });
        trimId = trim.id;
        await prisma.build.createMany({
            data: Array.from({ length: ROWS }, (_, i) => ({
                code: `AV-QC${String(i).padStart(6, '0')}`,
                trimId: trim.id,
                trimCode: trim.code,
                selectedOptionCodes: [],
                includedOptionCodes: [],
                basePrice: 1,
                optionsPrice: 0,
                totalPrice: 1,
                rulesVersion: 1,
            })),
        });
        await prisma.enquiry.createMany({
            data: Array.from({ length: ROWS }, (_, i) => ({
                type: EnquiryType.general,
                name: `Lead ${i}`,
                email: `lead${i}@example.com`,
                message: 'Hello',
                consent: true,
                consentAt: new Date(),
            })),
        });
        await prisma.article.createMany({
            data: Array.from({ length: ROWS }, (_, i) => ({
                slug: `qc-${i}`,
                title: `Title ${i}`,
                excerpt: 'Excerpt',
                category: ArticleCategory.design,
                coverImageUrl: 'https://cdn.avero.example/qc.jpg',
                authorName: 'Lena',
                body: { type: 'doc', content: [] },
                createdById: adminId,
                updatedById: adminId,
            })),
        });
    };

    beforeAll(async () => {
        let databaseUrl: string;
        ({ container: pgContainer, databaseUrl } = await startSeededPostgres({
            statStatements: true,
        }));
        ctx = await bootTestApp({
            inMemory: false,
            env: { DATABASE_URL: databaseUrl },
        });
        prisma = ctx.app.get(PrismaService);
        selects = await selectCounter(prisma);
        const admin = await prisma.adminUser.create({
            data: {
                email: 'ops@example.com',
                name: 'Ops',
                passwordHash: await PasswordUtil.hash(SECRET),
            },
        });
        await seedRows(admin.id);
        const res = await request(ctx.httpServer)
            .post(`${API}/${ADMIN_AUTH_ROUTE}/login`)
            .set('Origin', ORIGIN)
            .send({ email: 'ops@example.com', password: SECRET })
            .expect(HttpStatus.OK);
        const line = (res.headers['set-cookie'] as unknown as string[]).find(
            (c) => c.startsWith(`${ACCESS_COOKIE}=`),
        );
        access = (line ?? '').slice(ACCESS_COOKIE.length + 1).split(';')[0];
    });

    afterAll(async () => {
        await ctx?.close();
        await pgContainer?.stop();
    });

    it.each([
        ['E-16', 'admin/enquiries'],
        ['E-19', 'admin/builds'],
        ['E-21', 'admin/articles'],
        ['E-27', 'admin/models'],
        ['E-28', 'admin/trims'],
        ['E-29', 'admin/categories'],
        ['E-30', 'admin/options'],
        ['E-31', 'admin/trims/:trimId/options'],
        ['E-32', 'admin/rules'],
    ])('%s %s: SELECTs do not grow with the page', async (_id, route) => {
        const path = route.replace(':trimId', trimId);
        let small: Response | undefined;
        let large: Response | undefined;
        const one = await selects(async () => {
            small = await list(path, ONE).expect(HttpStatus.OK);
        });
        const all = await selects(async () => {
            large = await list(path, ALL).expect(HttpStatus.OK);
        });
        const items = (res?: Response) => (res?.body as Page).data.items.length;
        expect(items(small)).toBe(ONE);
        expect(items(large)).toBeGreaterThan(ONE);
        expect({ route, all }).toEqual({ route, all: one });
        expect(all).toBeLessThanOrEqual(MAX_SELECTS);
    });
});
