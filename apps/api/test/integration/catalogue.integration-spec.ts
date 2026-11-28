import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { HttpStatus } from '@nestjs/common';
import request from 'supertest';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { ModelStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../src/common/database/prisma.service.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import { Currency } from '../../src/common/enums/catalogue.js';
import {
    CACHE_CLASSES,
    CACHE_CONTROL_HEADER,
    ETAG_HEADER,
    NO_STORE,
} from '../../src/common/enums/cache.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import { prismaCli, startSeededPostgres } from './seeded-postgres.js';
import { API_PREFIX } from '../../src/openapi.js';
import type { OPTION_CODES } from '../../../../packages/contract/src/optionCodes.js';
import type { CATEGORY_CODES } from '../../../../packages/contract/src/categoryCodes.js';

const CONTRACT_SRC = resolve(__dirname, '../../../../packages/contract/src');

interface ContractCodes {
    categories: typeof CATEGORY_CODES;
    options: typeof OPTION_CODES;
}

/**
 * @avero/contract is an ES module, which this CJS Jest runtime cannot load,
 * so the canonical lists are read through tsx in a child process.
 */
const readContractCodes = (): ContractCodes => {
    const script = `Promise.all([
        import(${JSON.stringify(`${CONTRACT_SRC}/categoryCodes.ts`)}),
        import(${JSON.stringify(`${CONTRACT_SRC}/optionCodes.ts`)}),
    ]).then(([c, o]) => console.log(JSON.stringify({
        categories: c.CATEGORY_CODES,
        options: o.OPTION_CODES,
    })))`;
    const out = execFileSync('pnpm', ['exec', 'tsx', '--eval', script], {
        encoding: 'utf8',
        shell: process.platform === 'win32',
    });
    return JSON.parse(out) as ContractCodes;
};

interface TrimData {
    code: string;
    basePrice: number;
    currency: Currency;
    specs: Record<string, unknown>;
}

interface ModelData {
    code: string;
    status: ModelStatus;
    trims: TrimData[];
}

describe('Catalogue read against seeded Postgres (integration)', () => {
    let pgContainer: StartedPostgreSqlContainer;
    let ctx: TestAppContext;
    let prisma: PrismaService;

    const countRows = async () => ({
        models: await prisma.model.count(),
        trims: await prisma.trim.count(),
        categories: await prisma.optionCategory.count(),
        options: await prisma.option.count(),
        trimOptions: await prisma.trimOption.count(),
        rules: await prisma.optionRule.count(),
        revisions: await prisma.catalogueRevision.count(),
        admins: await prisma.adminUser.count(),
    });

    let databaseUrl: string;

    beforeAll(async () => {
        ({ container: pgContainer, databaseUrl } = await startSeededPostgres());

        ctx = await bootTestApp({
            inMemory: false,
            env: { DATABASE_URL: databaseUrl },
        });
        prisma = ctx.app.get(PrismaService);
    });

    afterAll(async () => {
        await ctx?.close();
        await pgContainer?.stop();
    });

    const getModel = (code: string) =>
        request(ctx.httpServer).get(`/${API_PREFIX}/models/${code}`);

    it('returns the GT with its trims, prices and specs', async () => {
        const res = await getModel('gt').expect(HttpStatus.OK);
        const model = (res.body as { data: ModelData }).data;

        expect(model).toMatchObject({
            code: 'gt',
            name: 'AVERO GT',
            tagline: 'Grand touring, redrawn.',
            status: ModelStatus.live,
        });
        expect(model.trims.map((t) => t.code)).toEqual([
            'gt-launch-edition',
            'gt-touring',
        ]);
        expect(model.trims[0]).toMatchObject({
            name: 'Launch Edition',
            basePrice: 18950000,
            currency: Currency.EUR,
            specs: {
                powerKw: 485,
                torqueNm: 800,
                zeroTo100S: 3.4,
                topSpeedKmh: 315,
                weightKg: 1790,
            },
        });
    });

    it('returns a teaser with no trims', async () => {
        const res = await getModel('rs').expect(HttpStatus.OK);
        expect((res.body as { data: ModelData }).data).toMatchObject({
            code: 'rs',
            status: ModelStatus.teaser,
            trims: [],
        });
    });

    it('returns 404 MODEL_NOT_FOUND for an unknown code', async () => {
        const res = await getModel('zz').expect(HttpStatus.NOT_FOUND);
        expect(res.body).toMatchObject({
            error: { code: ErrorCode.MODEL_NOT_FOUND },
        });
    });

    it.each(['GT', 'gt_x', '-gt', 'a'.repeat(65)])(
        'returns 400 for the malformed code %s',
        async (code) => {
            await getModel(code).expect(HttpStatus.BAD_REQUEST);
        },
    );

    it('sends the catalogue cache class with a weak ETag', async () => {
        const res = await getModel('gt').expect(HttpStatus.OK);
        expect(res.headers[CACHE_CONTROL_HEADER.toLowerCase()]).toBe(
            CACHE_CLASSES.catalogue,
        );
        expect(res.headers[ETAG_HEADER.toLowerCase()]).toMatch(/^W\/".+"$/);
    });

    it('answers a matching If-None-Match with 304 and no body', async () => {
        const first = await getModel('gt').expect(HttpStatus.OK);
        const tag = String(first.headers[ETAG_HEADER.toLowerCase()]);

        const res = await getModel('gt')
            .set('If-None-Match', tag)
            .expect(HttpStatus.NOT_MODIFIED);
        expect(res.text).toBeFalsy();
    });

    it('changes the ETag after a trim edit', async () => {
        const before = await getModel('gt').expect(HttpStatus.OK);
        await prisma.trim.update({
            where: { code: 'gt-touring' },
            data: { updatedAt: new Date() },
        });
        const after = await getModel('gt').expect(HttpStatus.OK);
        expect(after.headers[ETAG_HEADER.toLowerCase()]).not.toBe(
            before.headers[ETAG_HEADER.toLowerCase()],
        );
    });

    it('sends no-store and no ETag on a 404', async () => {
        const res = await getModel('zz').expect(HttpStatus.NOT_FOUND);
        expect(res.headers[CACHE_CONTROL_HEADER.toLowerCase()]).toBe(NO_STORE);
        expect(res.headers[ETAG_HEADER.toLowerCase()]).toBeUndefined();
    });

    describe('GET /models (E-01)', () => {
        const getLineup = () =>
            request(ctx.httpServer).get(`/${API_PREFIX}/models`);

        it('lists every model, teasers included, in lineup order', async () => {
            const res = await getLineup().expect(HttpStatus.OK);
            const { items } = (res.body as { data: { items: unknown[] } }).data;

            expect(items).toEqual([
                {
                    code: 'gt',
                    name: 'AVERO GT',
                    tagline: 'Grand touring, redrawn.',
                    status: ModelStatus.live,
                    sortOrder: 0,
                },
                expect.objectContaining({
                    code: 'rs',
                    status: ModelStatus.teaser,
                }),
                expect.objectContaining({
                    code: 'x',
                    status: ModelStatus.teaser,
                }),
            ]);
        });

        it('sends the catalogue class and answers If-None-Match with 304 (Q-CA-01, Q-CA-02)', async () => {
            const first = await getLineup().expect(HttpStatus.OK);
            expect(first.headers[CACHE_CONTROL_HEADER.toLowerCase()]).toBe(
                CACHE_CLASSES.catalogue,
            );
            const tag = String(first.headers[ETAG_HEADER.toLowerCase()]);
            expect(tag).toMatch(/^W\/".+"$/);

            const res = await getLineup()
                .set('If-None-Match', tag)
                .expect(HttpStatus.NOT_MODIFIED);
            expect(res.text).toBeFalsy();
        });

        it('changes the ETag after a version-bumping write (Q-CA-03)', async () => {
            const before = await getLineup().expect(HttpStatus.OK);
            const latest = await prisma.catalogueRevision.aggregate({
                _max: { version: true },
            });
            await prisma.catalogueRevision.create({
                data: {
                    version: (latest._max.version ?? 0) + 1,
                    summary: 'E-01 ETag test',
                },
            });

            const after = await getLineup()
                .set(
                    'If-None-Match',
                    String(before.headers[ETAG_HEADER.toLowerCase()]),
                )
                .expect(HttpStatus.OK);
            expect(after.headers[ETAG_HEADER.toLowerCase()]).not.toBe(
                before.headers[ETAG_HEADER.toLowerCase()],
            );
        });
    });

    it('seeds exactly the contract option and category codes', async () => {
        const categories = await prisma.optionCategory.findMany({
            select: { code: true },
            orderBy: { sortOrder: 'asc' },
        });
        const contract = readContractCodes();
        expect(categories.map((c) => c.code)).toEqual(contract.categories);

        const options = await prisma.option.findMany({
            select: { code: true, category: { select: { code: true } } },
        });
        const seeded = Object.fromEntries(
            options.map((o) => [o.code, o.category.code]),
        );
        expect(seeded).toEqual(contract.options);
    });

    it('leaves row counts unchanged when the seed runs again (Q-DI-12)', async () => {
        const before = await countRows();
        prismaCli(['db', 'seed'], databaseUrl);
        expect(await countRows()).toEqual(before);
    });
});
