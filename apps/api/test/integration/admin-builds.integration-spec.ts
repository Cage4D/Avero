import { loadavg } from 'node:os';
import { HttpStatus } from '@nestjs/common';
import request, { type Response } from 'supertest';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { EnquiryType } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../src/common/database/prisma.service.js';
import {
    ACCESS_COOKIE,
    ADMIN_AUTH_ROUTE,
} from '../../src/common/enums/auth.js';
import { NO_STORE } from '../../src/common/enums/cache.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import type { ErrorEnvelope } from '../../src/common/errors/app.exception.js';
import { PasswordUtil } from '../../src/lib/password.js';
import type {
    AdminBuildPageDto,
    PopularOptionsDto,
} from '../../src/modules/core/admin-builds/dto/index.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import { startSeededPostgres } from './seeded-postgres.js';

const SECRET = 'correct-horse-battery';
const ORIGIN = 'http://localhost:3000';
const API = `/${API_PREFIX}`;
/**
 * Q-PF-05: E-20 budget at 10k builds. The budget is asserted when the run is
 * controlled (CI, or a 1-minute load under PERF_QUIET_LOAD); on a busy shared
 * machine the assertion keeps headroom, so load cannot fail it.
 */
const PERF_BUILDS = 10_000;
const PERF_BUDGET_MS = 200;
const PERF_LOADED_ASSERT_MS = 600;
const PERF_QUIET_LOAD = 8;

const dataOf = <T>(res: Response) => (res.body as { data: T }).data;

describe('Admin builds: E-19 list and E-20 popular options (integration)', () => {
    let pgContainer: StartedPostgreSqlContainer;
    let ctx: TestAppContext;
    let prisma: PrismaService;
    let access: string;
    let built = 0;

    const get = (path: string, query: Record<string, string | number> = {}) =>
        request(ctx.httpServer)
            .get(`${API}/admin/builds${path}`)
            .query(query)
            .set('Cookie', `${ACCESS_COOKIE}=${access}`);

    const build = (
        trimCode: string,
        createdAt: string,
        selected: string[],
        included: string[] = [],
    ) => {
        built += 1;
        return prisma.build.create({
            data: {
                code: `AV-TEST${String(built).padStart(4, '0')}`,
                trim: { connect: { code: trimCode } },
                trimCode,
                selectedOptionCodes: selected,
                includedOptionCodes: included,
                basePrice: 100,
                optionsPrice: 0,
                totalPrice: 100,
                rulesVersion: 1,
                createdAt: new Date(createdAt),
            },
        });
    };

    const enquireAbout = (buildId: string, times: number) =>
        prisma.enquiry.createMany({
            data: Array.from({ length: times }, (_, i) => ({
                type: EnquiryType.vehicle,
                name: `Lead ${i}`,
                email: `lead${i}@example.com`,
                message: 'About this build.',
                consent: true,
                consentAt: new Date(),
                buildId,
            })),
        });

    beforeAll(async () => {
        let databaseUrl: string;
        ({ container: pgContainer, databaseUrl } = await startSeededPostgres());
        ctx = await bootTestApp({
            inMemory: false,
            env: { DATABASE_URL: databaseUrl },
        });
        prisma = ctx.app.get(PrismaService);
        await prisma.adminUser.create({
            data: {
                email: 'ops@example.com',
                name: 'Ops',
                passwordHash: await PasswordUtil.hash(SECRET),
            },
        });
        const res = await request(ctx.httpServer)
            .post(`${API}/${ADMIN_AUTH_ROUTE}/login`)
            .set('Origin', ORIGIN)
            .send({ email: 'ops@example.com', password: SECRET })
            .expect(HttpStatus.OK);
        const cookies = res.headers['set-cookie'] as unknown as string[];
        const line = cookies.find((c) => c.startsWith(`${ACCESS_COOKIE}=`));
        access = (line ?? '').slice(ACCESS_COOKIE.length + 1).split(';')[0];

        const carbon = ['wheel-21-carbon', 'pkg-performance'];
        const brakes = ['brakes-carbon-ceramic'];
        // Inside [2027-02-01, 2027-03-02): five builds.
        const a = await build(
            'gt-launch-edition',
            '2027-02-01T00:00:00Z',
            ['paint-obsidian-black', ...carbon],
            brakes,
        );
        const b = await build(
            'gt-launch-edition',
            '2027-02-10T12:00:00Z',
            ['paint-obsidian-black', ...carbon],
            brakes,
        );
        await build(
            'gt-touring',
            '2027-02-20T12:00:00Z',
            ['paint-obsidian-black', ...carbon],
            brakes,
        );
        await build('gt-touring', '2027-02-25T12:00:00Z', [
            'paint-titanium-silver',
            'wheel-21-forged-graphite',
        ]);
        await build('gt-launch-edition', '2027-03-01T23:59:59Z', [
            'paint-ivory-pearl',
            'wheel-21-forged-graphite',
        ]);
        // Just outside the window on both sides.
        await build('gt-launch-edition', '2027-01-31T23:59:59Z', [
            'paint-ivory-pearl',
            'wheel-21-forged-graphite',
        ]);
        await build('gt-launch-edition', '2027-03-02T00:00:00Z', [
            'paint-ivory-pearl',
            'wheel-21-forged-graphite',
        ]);
        await enquireAbout(a.id, 2);
        await enquireAbout(b.id, 1);
    });

    afterAll(async () => {
        await ctx?.close();
        await pgContainer?.stop();
    });

    describe('E-20 popular options (S-21)', () => {
        it('counts selected codes in [from, to) exactly, top N per category, shares to 3 decimals', async () => {
            const res = await get('/popular-options', {
                from: '2027-02-01',
                to: '2027-03-02',
                categories: 'wheels,paint,package,interior',
                top: 2,
            }).expect(HttpStatus.OK);

            expect(dataOf<PopularOptionsDto>(res)).toEqual({
                from: '2027-02-01',
                to: '2027-03-02',
                totalBuilds: 5,
                categories: [
                    {
                        category: 'wheels',
                        options: [
                            {
                                code: 'wheel-21-carbon',
                                name: '21" Carbon',
                                count: 3,
                                share: 0.6,
                            },
                            {
                                code: 'wheel-21-forged-graphite',
                                name: '21" Forged Graphite',
                                count: 2,
                                share: 0.4,
                            },
                        ],
                    },
                    {
                        category: 'paint',
                        // Pearl and silver tie at 1; the code breaks the tie and top 2 cuts silver.
                        options: [
                            {
                                code: 'paint-obsidian-black',
                                name: 'Obsidian Black',
                                count: 3,
                                share: 0.6,
                            },
                            {
                                code: 'paint-ivory-pearl',
                                name: 'Ivory Pearl',
                                count: 1,
                                share: 0.2,
                            },
                        ],
                    },
                    {
                        category: 'package',
                        // Carbon-Ceramic Brakes are only ever included, so they never count.
                        options: [
                            {
                                code: 'pkg-performance',
                                name: 'Performance Package',
                                count: 3,
                                share: 0.6,
                            },
                        ],
                    },
                    { category: 'interior', options: [] },
                ],
            });
            expect(res.headers['cache-control']).toBe(NO_STORE);
        });

        it('reports zero builds and empty categories for an empty window', async () => {
            const res = await get('/popular-options', {
                from: '2020-01-01',
                to: '2020-02-01',
            }).expect(HttpStatus.OK);
            expect(dataOf<PopularOptionsDto>(res)).toEqual({
                from: '2020-01-01',
                to: '2020-02-01',
                totalBuilds: 0,
                categories: [
                    { category: 'paint', options: [] },
                    { category: 'wheels', options: [] },
                ],
            });
        });

        it('refuses bad windows, categories and top with 400', async () => {
            const bad: Record<string, string | number>[] = [
                { from: '2027-03-01', to: '2027-02-01' },
                { from: '2025-01-01', to: '2026-01-03' },
                { from: '2027-02-30' },
                { categories: 'Paint' },
                { top: 0 },
                { top: 21 },
            ];
            for (const query of bad) {
                const res = await get('/popular-options', query).expect(
                    HttpStatus.BAD_REQUEST,
                );
                expect((res.body as ErrorEnvelope).error.code).toBe(
                    ErrorCode.VALIDATION_FAILED,
                );
            }
        });
    });

    describe('E-19 admin list (S-07)', () => {
        it('pages newest first with enquiry counts until nextCursor is null', async () => {
            const expected = await prisma.build.findMany({
                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                select: { code: true, _count: { select: { enquiries: true } } },
            });
            const seen: { code: string; enquiryCount: number }[] = [];
            let cursor: string | null = null;
            do {
                const res: Response = await get('', {
                    limit: 3,
                    ...(cursor && { cursor }),
                }).expect(HttpStatus.OK);
                const page = dataOf<AdminBuildPageDto>(res);
                seen.push(
                    ...page.items.map(({ code, enquiryCount }) => ({
                        code,
                        enquiryCount,
                    })),
                );
                cursor = page.nextCursor;
            } while (cursor);

            expect(seen).toEqual(
                expected.map((b) => ({
                    code: b.code,
                    enquiryCount: b._count.enquiries,
                })),
            );
            expect(seen.map((s) => s.enquiryCount).sort()).toEqual([
                0, 0, 0, 0, 0, 1, 2,
            ]);
        });

        it('returns items in the E-05 shape plus enquiryCount', async () => {
            const res = await get('', { limit: 1 }).expect(HttpStatus.OK);
            const [item] = dataOf<AdminBuildPageDto>(res).items;
            expect(Object.keys(item).sort()).toEqual(
                [
                    'code',
                    'createdAt',
                    'enquiryCount',
                    'included',
                    'model',
                    'outdated',
                    'price',
                    'rulesVersion',
                    'selected',
                    'trim',
                ].sort(),
            );
        });

        it('filters by trim and by [from, to)', async () => {
            const touring = await get('', { trim: 'gt-touring' }).expect(
                HttpStatus.OK,
            );
            expect(
                dataOf<AdminBuildPageDto>(touring).items.map((i) => i.trim),
            ).toEqual(['gt-touring', 'gt-touring']);
            const window = await get('', {
                from: '2027-02-01',
                to: '2027-03-02',
            }).expect(HttpStatus.OK);
            expect(dataOf<AdminBuildPageDto>(window).items).toHaveLength(5);
        });

        it('refuses a tampered cursor with 400, and both routes without a session with 401 (Q-AZ-02)', async () => {
            await get('', { cursor: 'tampered' }).expect(
                HttpStatus.BAD_REQUEST,
            );
            for (const path of ['', '/popular-options']) {
                await request(ctx.httpServer)
                    .get(`${API}/admin/builds${path}`)
                    .expect(HttpStatus.UNAUTHORIZED);
            }
        });
    });

    it(`Q-PF-05: E-20 stays under ${PERF_BUDGET_MS} ms warm at ${PERF_BUILDS} builds`, async () => {
        const trim = await prisma.trim.findUniqueOrThrow({
            where: { code: 'gt-launch-edition' },
        });
        const paints = [
            'paint-obsidian-black',
            'paint-titanium-silver',
            'paint-ivory-pearl',
        ];
        const wheels = ['wheel-21-forged-graphite', 'wheel-21-carbon'];
        const start = Date.parse('2026-06-01T00:00:00Z');
        await prisma.build.createMany({
            data: Array.from({ length: PERF_BUILDS }, (_, i) => ({
                code: `AV-PERF${String(i).padStart(5, '0')}`,
                trimId: trim.id,
                trimCode: trim.code,
                selectedOptionCodes: [
                    paints[i % 3],
                    wheels[i % 2],
                    'pkg-performance',
                ],
                includedOptionCodes: ['brakes-carbon-ceramic'],
                basePrice: 100,
                optionsPrice: 0,
                totalPrice: 100,
                rulesVersion: 1,
                createdAt: new Date(start + (i % 29) * 86_400_000),
            })),
        });
        const query = { from: '2026-06-01', to: '2026-07-01' };
        const warm = await get('/popular-options', query).expect(HttpStatus.OK);
        expect(dataOf<PopularOptionsDto>(warm).totalBuilds).toBe(PERF_BUILDS);

        const load = loadavg()[0];
        const controlled = process.env.CI === 'true' || load < PERF_QUIET_LOAD;
        const limit = controlled ? PERF_BUDGET_MS : PERF_LOADED_ASSERT_MS;
        const timings: number[] = [];
        for (let i = 0; i < 5; i++) {
            const t = performance.now();
            await get('/popular-options', query).expect(HttpStatus.OK);
            timings.push(performance.now() - t);
        }
        const median = [...timings].sort((x, y) => x - y)[2];
        // Written straight to stdout: the test app's Nest logger is silent.
        process.stdout.write(
            `Q-PF-05 E-20 warm at ${PERF_BUILDS} builds: ${timings.map((t) => t.toFixed(1)).join(', ')} ms; median ${median.toFixed(1)} ms; load ${load.toFixed(1)}, asserting < ${limit} ms (budget ${PERF_BUDGET_MS})\n`,
        );
        expect(median).toBeLessThan(limit);
    }, 120_000);
});
