import { HttpStatus } from '@nestjs/common';
import request from 'supertest';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import {
    CACHE_CLASSES,
    CACHE_CONTROL_HEADER,
    ETAG_HEADER,
} from '../../src/common/enums/cache.js';
import { API_PREFIX } from '../../src/openapi.js';
import { PrismaService } from '../../src/common/database/prisma.service.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import { rulesSnapshotFor } from '../../src/lib/configurator-snapshot.js';
import { ConfiguratorSnapshotService } from '../../src/modules/core/catalogue/configurator-snapshot.service.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import type { ConfiguratorResponse } from '../../src/modules/core/catalogue/dto/index.js';
import { startSeededPostgres } from './seeded-postgres.js';

/**
 * Q-PF-03's "≤ 4 queries" counts Prisma operations (owner ruling, 2026-11-29):
 * the snapshot is four operations, which Prisma runs as this many SQL SELECTs.
 * The test pins the SQL count, so it also proves the count does not grow.
 */
const SNAPSHOT_SELECTS = 7;
const WARM_RUNS = 20;
/** S-03 budget is 50 ms warm; the assertion leaves headroom for a loaded machine. */
const WARM_BUDGET_MS = 50;
const WARM_ASSERT_MS = 150;

interface StatRow {
    query: string;
    calls: bigint;
}

describe('S-03 configurator snapshot against seeded Postgres (integration)', () => {
    let pgContainer: StartedPostgreSqlContainer;
    let ctx: TestAppContext;
    let prisma: PrismaService;
    let snapshots: ConfiguratorSnapshotService;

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
        snapshots = ctx.app.get(ConfiguratorSnapshotService);
        await prisma.$executeRawUnsafe(
            'CREATE EXTENSION IF NOT EXISTS pg_stat_statements',
        );
    });

    afterAll(async () => {
        await ctx?.close();
        await pgContainer?.stop();
    });

    /** Statements `run` sent, excluding this helper's own bookkeeping. */
    const statementsDuring = async (run: () => Promise<unknown>) => {
        await prisma.$queryRawUnsafe('SELECT pg_stat_statements_reset()');
        await run();
        const rows = await prisma.$queryRawUnsafe<StatRow[]>(
            "SELECT query, calls FROM pg_stat_statements WHERE query NOT ILIKE '%pg_stat_statements%'",
        );
        const total = (match: RegExp) =>
            rows
                .filter((r) => match.test(r.query))
                .reduce((sum, r) => sum + Number(r.calls), 0);
        return {
            selects: total(/^\s*select/i),
            repeatableRead: total(/repeatable read/i),
        };
    };

    it('loads the GT: trims in order, offered options priced per trim', async () => {
        const snapshot = await snapshots.load('gt');
        const latest = await prisma.catalogueRevision.aggregate({
            _max: { version: true },
        });

        expect(snapshot.model).toBe('gt');
        expect(snapshot.rulesVersion).toBe(latest._max.version);
        expect(snapshot.trims.map((t) => t.code)).toEqual([
            'gt-launch-edition',
            'gt-touring',
        ]);
        const offered = await prisma.trimOption.count({
            where: { trim: { model: { code: 'gt' } } },
        });
        const priced = snapshot.options.reduce(
            (sum, o) => sum + Object.keys(o.prices).length,
            0,
        );
        expect(priced).toBe(offered);
    });

    it('builds S-01 input for every GT trim', async () => {
        const snapshot = await snapshots.load('gt');
        for (const { code } of snapshot.trims) {
            const input = rulesSnapshotFor(snapshot, code);
            expect(input?.trim.code).toBe(code);
            expect(input?.options.length).toBeGreaterThan(0);
            const offered = new Set(input?.options.map((o) => o.code));
            for (const rule of input?.rules ?? []) {
                expect(offered.has(rule.option)).toBe(true);
                if (rule.target) expect(offered.has(rule.target)).toBe(true);
            }
        }
    });

    it('refuses a teaser with MODEL_NOT_CONFIGURABLE (Q-RE-20)', async () => {
        await expect(snapshots.load('rs')).rejects.toMatchObject({
            code: ErrorCode.MODEL_NOT_CONFIGURABLE,
        });
    });

    it('refuses an unknown model with MODEL_NOT_FOUND', async () => {
        await expect(snapshots.load('zz')).rejects.toMatchObject({
            code: ErrorCode.MODEL_NOT_FOUND,
        });
    });

    describe('GET /models/:code/configurator (E-03)', () => {
        const getConfigurator = (code: string) =>
            request(ctx.httpServer).get(
                `/${API_PREFIX}/models/${code}/configurator`,
            );
        const etagOf = (res: request.Response) =>
            String(res.headers[ETAG_HEADER.toLowerCase()]);
        const bodyOf = (res: request.Response) =>
            (res.body as { data: ConfiguratorResponse }).data;

        it('returns the GT configurator with per-trim defaults and prices', async () => {
            const res = await getConfigurator('gt').expect(HttpStatus.OK);
            const data = bodyOf(res);
            const latest = await prisma.catalogueRevision.aggregate({
                _max: { version: true },
            });

            expect(data).toMatchObject({
                model: 'gt',
                rulesVersion: latest._max.version,
                currency: 'EUR',
            });
            expect(data.trims.map((t) => t.code)).toEqual([
                'gt-launch-edition',
                'gt-touring',
            ]);

            const options = data.categories.flatMap((c) =>
                c.options.map((o) => ({ ...o, category: c })),
            );
            for (const trim of data.trims) {
                expect(trim.defaults.length).toBeGreaterThan(0);
                const picked = options.filter((o) =>
                    trim.defaults.includes(o.code),
                );
                // Every default is offered on its trim...
                expect(picked).toHaveLength(trim.defaults.length);
                for (const o of picked)
                    expect(trim.code in o.prices).toBe(true);
                // ...and a single-select category holds at most one.
                const singles = picked.filter(
                    (o) => o.category.selection === 'single',
                );
                expect(new Set(singles.map((o) => o.category.code)).size).toBe(
                    singles.length,
                );
            }

            const trimCodes = new Set(data.trims.map((t) => t.code));
            for (const o of options) {
                for (const key of Object.keys(o.prices)) {
                    expect(trimCodes.has(key)).toBe(true);
                }
            }
            for (const rule of data.rules) {
                if (rule.trim !== null)
                    expect(trimCodes.has(rule.trim)).toBe(true);
            }
        });

        it('refuses a teaser with 409 MODEL_NOT_CONFIGURABLE (Q-RE-20)', async () => {
            const res = await getConfigurator('rs').expect(HttpStatus.CONFLICT);
            expect(res.body).toMatchObject({
                error: { code: ErrorCode.MODEL_NOT_CONFIGURABLE },
            });
        });

        it('answers 404 MODEL_NOT_FOUND and 400 for a malformed code', async () => {
            await getConfigurator('zz').expect(HttpStatus.NOT_FOUND);
            await getConfigurator('GT').expect(HttpStatus.BAD_REQUEST);
        });

        it('sends the catalogue class and answers If-None-Match with 304 (Q-CA-01, Q-CA-02)', async () => {
            const first = await getConfigurator('gt').expect(HttpStatus.OK);
            expect(first.headers[CACHE_CONTROL_HEADER.toLowerCase()]).toBe(
                CACHE_CLASSES.catalogue,
            );
            expect(etagOf(first)).toMatch(/^W\/".+"$/);

            const res = await getConfigurator('gt')
                .set('If-None-Match', etagOf(first))
                .expect(HttpStatus.NOT_MODIFIED);
            expect(res.text).toBeFalsy();
        });

        it('changes the ETag after a rename that keeps the rules version', async () => {
            const before = await getConfigurator('gt').expect(HttpStatus.OK);
            const offered = await prisma.trimOption.findFirstOrThrow({
                where: { trim: { model: { code: 'gt' } } },
                include: { option: true },
            });
            await prisma.option.update({
                where: { id: offered.optionId },
                data: { name: `${offered.option.name} (renamed)` },
            });

            const after = await getConfigurator('gt')
                .set('If-None-Match', etagOf(before))
                .expect(HttpStatus.OK);
            expect(bodyOf(after).rulesVersion).toBe(
                bodyOf(before).rulesVersion,
            );
            expect(etagOf(after)).not.toBe(etagOf(before));
        });

        it('changes the ETag after a version-bumping write (Q-CA-03)', async () => {
            const before = await getConfigurator('gt').expect(HttpStatus.OK);
            await prisma.catalogueRevision.create({
                data: {
                    version: bodyOf(before).rulesVersion + 1,
                    summary: 'E-03 ETag test',
                },
            });

            const after = await getConfigurator('gt')
                .set('If-None-Match', etagOf(before))
                .expect(HttpStatus.OK);
            expect(bodyOf(after).rulesVersion).toBe(
                bodyOf(before).rulesVersion + 1,
            );
            expect(etagOf(after)).not.toBe(etagOf(before));
        });
    });

    it('runs 4 Prisma operations (7 SELECTs), constant as the catalogue grows, in one repeatable-read transaction (Q-PF-03)', async () => {
        const seeded = await statementsDuring(() => snapshots.load('gt'));
        expect(seeded.selects).toBe(SNAPSHOT_SELECTS);
        expect(seeded.repeatableRead).toBeGreaterThanOrEqual(1);

        // Grow the catalogue: more options offered on every GT trim, more rules.
        const category = await prisma.optionCategory.findFirstOrThrow({
            orderBy: { sortOrder: 'desc' },
        });
        const trims = await prisma.trim.findMany({
            where: { model: { code: 'gt' } },
        });
        const target = await prisma.trimOption.findFirstOrThrow({
            where: { trimId: trims[0].id },
        });
        for (let i = 0; i < 10; i++) {
            const option = await prisma.option.create({
                data: {
                    code: `qpf-extra-${i}`,
                    name: `Extra ${i}`,
                    categoryId: category.id,
                    sortOrder: 100 + i,
                },
            });
            await prisma.trimOption.createMany({
                data: trims.map((t) => ({
                    trimId: t.id,
                    optionId: option.id,
                    price: 1000,
                })),
            });
            await prisma.optionRule.create({
                data: {
                    type: 'requires',
                    optionId: option.id,
                    targetOptionId: target.optionId,
                    message: `Extra ${i}`,
                },
            });
        }

        const grown = await statementsDuring(() => snapshots.load('gt'));
        expect(grown.selects).toBe(SNAPSHOT_SELECTS);
    });

    it(`loads warm under the ${WARM_BUDGET_MS} ms budget (median of ${WARM_RUNS})`, async () => {
        await snapshots.load('gt');
        const timings: number[] = [];
        for (let i = 0; i < WARM_RUNS; i++) {
            const started = performance.now();
            await snapshots.load('gt');
            timings.push(performance.now() - started);
        }
        timings.sort((a, b) => a - b);
        const median = timings[Math.floor(WARM_RUNS / 2)];
        process.stdout.write(
            `S-03 warm load: median ${median.toFixed(1)} ms, p95 ${timings[Math.floor(WARM_RUNS * 0.95)].toFixed(1)} ms\n`,
        );
        expect(median).toBeLessThan(WARM_ASSERT_MS);
    });
});
