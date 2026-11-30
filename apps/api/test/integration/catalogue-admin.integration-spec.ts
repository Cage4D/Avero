import { HttpStatus } from '@nestjs/common';
import request, { type Response } from 'supertest';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { PrismaService } from '../../src/common/database/prisma.service.js';
import {
    ACCESS_COOKIE,
    ADMIN_AUTH_ROUTE,
} from '../../src/common/enums/auth.js';
import { CODE_IN_USE_BY_BUILDS } from '../../src/common/enums/catalogue-admin.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import type { ErrorEnvelope } from '../../src/common/errors/app.exception.js';
import { PasswordUtil } from '../../src/lib/password.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import { createAssetVersion } from './asset-fixtures.js';
import { startSeededPostgres } from './seeded-postgres.js';

const SECRET = 'correct-horse-battery';
const ORIGIN = 'http://localhost:3000';
const API = `/${API_PREFIX}`;

interface Write<T = Record<string, unknown>> {
    item: T;
    rulesVersion: number;
    warnings: {
        code: string;
        optionCode: string;
        modelCode: string;
        assetVersion: string;
    }[];
}

const dataOf = <T>(res: Response) => (res.body as { data: T }).data;
const errorOf = (res: Response) => (res.body as ErrorEnvelope).error;

describe('Catalogue admin: E-27–E-32 guards, versions and INV-02 (integration)', () => {
    let pg: StartedPostgreSqlContainer;
    let ctx: TestAppContext;
    let prisma: PrismaService;
    let adminId: string;
    let access: string;
    const ids: Record<string, string> = {};

    const admin = (method: 'get' | 'post' | 'patch' | 'delete', path: string) =>
        request(ctx.httpServer)
            [method](`${API}/admin/${path}`)
            .set('Origin', ORIGIN)
            .set('Cookie', `${ACCESS_COOKIE}=${access}`);
    const version = async () =>
        (await prisma.catalogueRevision.aggregate({ _max: { version: true } }))
            ._max.version ?? 0;
    const basePrice = async (code: string) =>
        (await prisma.trim.findUniqueOrThrow({ where: { code } })).basePrice;

    beforeAll(async () => {
        let databaseUrl: string;
        ({ container: pg, databaseUrl } = await startSeededPostgres());
        ctx = await bootTestApp({
            inMemory: false,
            env: { DATABASE_URL: databaseUrl },
        });
        prisma = ctx.app.get(PrismaService);
        adminId = (
            await prisma.adminUser.create({
                data: {
                    email: 'cat@example.com',
                    name: 'Cat',
                    passwordHash: await PasswordUtil.hash(SECRET),
                },
            })
        ).id;
        const res = await request(ctx.httpServer)
            .post(`${API}/${ADMIN_AUTH_ROUTE}/login`)
            .set('Origin', ORIGIN)
            .send({ email: 'cat@example.com', password: SECRET })
            .expect(HttpStatus.OK);
        const line = (res.headers['set-cookie'] as unknown as string[]).find(
            (c) => c.startsWith(`${ACCESS_COOKIE}=`),
        );
        access = (line ?? '').slice(ACCESS_COOKIE.length + 1).split(';')[0];
        for (const trim of await prisma.trim.findMany())
            ids[trim.code] = trim.id;
        for (const option of await prisma.option.findMany())
            ids[option.code] = option.id;
    });

    afterAll(async () => {
        await ctx?.close();
        await pg?.stop();
    });

    it('Q-DI-09: the seed satisfies INV-02, so a harmless write passes', async () => {
        const res = await admin('patch', `trims/${ids['gt-touring']}`).send({
            name: 'Touring',
        });
        expect(res.status).toBe(HttpStatus.OK);
        expect(dataOf<Write>(res).rulesVersion).toBe(await version());
    });

    it('Q-DI-06: a basePrice change records exactly one revision; a name change none', async () => {
        const before = await version();
        const price = await basePrice('gt-touring');
        const bumped = await admin('patch', `trims/${ids['gt-touring']}`)
            .send({ basePrice: price + 100 })
            .expect(HttpStatus.OK);
        expect(dataOf<Write>(bumped).rulesVersion).toBe(before + 1);
        const revision = await prisma.catalogueRevision.findUniqueOrThrow({
            where: { version: before + 1 },
        });
        expect(revision).toMatchObject({
            summary: `trims updated gt-touring: basePrice ${price} → ${price + 100}`,
            changedById: adminId,
        });

        await admin('patch', `trims/${ids['gt-touring']}`)
            .send({ name: 'Touring II' })
            .expect(HttpStatus.OK);
        expect(await version()).toBe(before + 1);
    });

    it('Q-CA-03: a version-bumping write changes the catalogue ETags', async () => {
        const lineup = await request(ctx.httpServer)
            .get(`${API}/models/gt/configurator`)
            .expect(HttpStatus.OK);
        await admin('patch', `trims/${ids['gt-touring']}`)
            .send({ basePrice: (await basePrice('gt-touring')) + 1 })
            .expect(HttpStatus.OK);
        const after = await request(ctx.httpServer)
            .get(`${API}/models/gt/configurator`)
            .set('If-None-Match', lineup.headers.etag);
        expect(after.status).toBe(HttpStatus.OK);
        expect(after.headers.etag).not.toBe(lineup.headers.etag);
    });

    it('Q-DI-07: two concurrent bumps get versions N+1 and N+2 (advisory lock)', async () => {
        const n = await version();
        const [a, b] = await Promise.all([
            admin('patch', `trims/${ids['gt-touring']}`).send({
                basePrice: (await basePrice('gt-touring')) + 7,
            }),
            admin('patch', `trims/${ids['gt-launch-edition']}`).send({
                basePrice: (await basePrice('gt-launch-edition')) + 9,
            }),
        ]);
        expect([a.status, b.status]).toEqual([HttpStatus.OK, HttpStatus.OK]);
        expect(
            [
                dataOf<Write>(a).rulesVersion,
                dataOf<Write>(b).rulesVersion,
            ].sort(),
        ).toEqual([n + 1, n + 2]);
        const revisions = await prisma.catalogueRevision.findMany({
            where: { version: { gt: n } },
            orderBy: { version: 'asc' },
        });
        expect(revisions.map((r) => r.version)).toEqual([n + 1, n + 2]);
        expect(revisions.map((r) => r.summary.split(':')[0]).sort()).toEqual([
            'trims updated gt-launch-edition',
            'trims updated gt-touring',
        ]);
    });

    it('Q-DI-09: a write that breaks INV-02 is 422 and leaves no trace', async () => {
        const n = await version();
        const res = await admin(
            'patch',
            `options/${ids['paint-titanium-silver']}`,
        ).send({ isDefault: true });
        expect(res.status).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
        expect(errorOf(res).code).toBe(ErrorCode.CATALOGUE_INVARIANT);
        const { issues } = errorOf(res).details as {
            issues: { kind: string; category?: string; model: string }[];
        };
        expect(issues).toContainEqual(
            expect.objectContaining({
                kind: 'defaultCount',
                category: 'paint',
                model: 'gt',
            }),
        );
        const silver = await prisma.option.findUniqueOrThrow({
            where: { code: 'paint-titanium-silver' },
        });
        expect(silver.isDefault).toBe(false);
        expect(await version()).toBe(n);
    });

    it('RULE_CONFLICT: a requires cycle and a requires/excludes contradiction are refused', async () => {
        const cycle = await admin('post', 'rules').send({
            type: 'requires',
            optionCode: 'pkg-performance',
            targetOptionCode: 'wheel-21-carbon',
            message: 'cycle',
        });
        expect(cycle.status).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
        expect(errorOf(cycle).details).toEqual({
            issues: [
                {
                    kind: 'requiresCycle',
                    codes: [
                        'pkg-performance',
                        'wheel-21-carbon',
                        'pkg-performance',
                    ],
                    trim: null,
                },
            ],
        });
        const contradiction = await admin('post', 'rules').send({
            type: 'excludes',
            optionCode: 'wheel-21-carbon',
            targetOptionCode: 'pkg-performance',
            message: 'no',
        });
        expect(errorOf(contradiction).code).toBe(ErrorCode.RULE_CONFLICT);
    });

    it('F-15: offering an option the live asset lacks returns a warning, bumps, and does not block', async () => {
        const asset = await createAssetVersion(prisma, {
            modelCode: 'gt',
            version: '2027.01.1',
            createdById: adminId,
        });
        const offered = (await prisma.option.findMany()).map((o) => o.code);
        await prisma.assetVersion.update({
            where: { id: asset.id },
            data: { variants: offered, isLive: true, liveAt: new Date() },
        });
        await admin('post', 'options')
            .send({
                code: 'paint-aurora-green',
                categoryCode: 'paint',
                name: 'Aurora Green',
                isDefault: false,
                sortOrder: 9,
            })
            .expect(HttpStatus.CREATED);

        const n = await version();
        const res = await admin('post', `trims/${ids['gt-touring']}/options`)
            .send({ optionCode: 'paint-aurora-green', price: 250000 })
            .expect(HttpStatus.CREATED);
        expect(dataOf<Write>(res)).toMatchObject({
            item: {
                trimCode: 'gt-touring',
                optionCode: 'paint-aurora-green',
                price: 250000,
            },
            rulesVersion: n + 1,
            warnings: [
                {
                    code: 'OPTION_NOT_IN_LIVE_ASSET',
                    optionCode: 'paint-aurora-green',
                    modelCode: 'gt',
                    assetVersion: '2027.01.1',
                },
            ],
        });
        const again = await admin(
            'post',
            `trims/${ids['gt-touring']}/options`,
        ).send({ optionCode: 'paint-aurora-green', price: 1 });
        expect(errorOf(again).code).toBe(ErrorCode.CODE_TAKEN);
    });

    it('E-29: rendersIn3d is quiet, and turning it on warns about the options the live GLB lacks', async () => {
        const live = await prisma.assetVersion.findFirstOrThrow({
            where: { model: { code: 'gt' }, isLive: true },
        });
        const pkg = await prisma.optionCategory.findUniqueOrThrow({
            where: { code: 'package' },
            include: {
                options: {
                    where: {
                        trims: { some: { trim: { model: { code: 'gt' } } } },
                    },
                    select: { code: true },
                },
            },
        });
        const pkgCodes = pkg.options.map((o) => o.code).sort();
        expect(pkg.rendersIn3d).toBe(false);
        expect(pkgCodes.length).toBeGreaterThan(0);
        await prisma.assetVersion.update({
            where: { id: live.id },
            data: {
                variants: live.variants.filter((c) => !pkgCodes.includes(c)),
            },
        });
        const warned = (res: Response) =>
            dataOf<Write>(res).warnings.map((w) => w.optionCode);

        // While package is off, its codes are not expected in the GLB.
        const offer = await admin(
            'post',
            `trims/${ids['gt-launch-edition']}/options`,
        )
            .send({ optionCode: 'paint-aurora-green', price: 1 })
            .expect(HttpStatus.CREATED);
        expect(warned(offer)).toContain('paint-aurora-green');
        expect(warned(offer).filter((c) => pkgCodes.includes(c))).toEqual([]);
        const green = await prisma.option.findUniqueOrThrow({
            where: { code: 'paint-aurora-green' },
        });
        await admin(
            'delete',
            `trims/${ids['gt-launch-edition']}/options/${green.id}`,
        ).expect(HttpStatus.NO_CONTENT);

        const n = await version();
        const on = await admin('patch', `categories/${pkg.id}`)
            .send({ rendersIn3d: true })
            .expect(HttpStatus.OK);
        expect(dataOf<Write>(on)).toMatchObject({
            item: { code: 'package', rendersIn3d: true },
            rulesVersion: n,
        });
        expect(warned(on).filter((c) => pkgCodes.includes(c))).toEqual(
            pkgCodes,
        );
        expect(await version()).toBe(n);

        const off = await admin('patch', `categories/${pkg.id}`)
            .send({ rendersIn3d: false })
            .expect(HttpStatus.OK);
        expect(dataOf<Write>(off).warnings).toEqual([]);
        await prisma.assetVersion.update({
            where: { id: live.id },
            data: { variants: live.variants },
        });
    });

    it('INV-07: an option code used by the live asset cannot change', async () => {
        const res = await admin(
            'patch',
            `options/${ids['paint-ivory-pearl']}`,
        ).send({ code: 'paint-pearl' });
        expect(res.status).toBe(HttpStatus.CONFLICT);
        expect(errorOf(res).code).toBe(ErrorCode.CODE_IN_USE);
    });

    it('Q-DI-05: an option code in a saved build cannot be renamed or deleted; its trim keeps its code', async () => {
        await prisma.build.create({
            data: {
                code: 'AV-7KQ2M9XD',
                trimId: ids['gt-launch-edition'],
                trimCode: 'gt-launch-edition',
                selectedOptionCodes: ['paint-aurora-green'],
                includedOptionCodes: [],
                basePrice: 1,
                optionsPrice: 0,
                totalPrice: 1,
                rulesVersion: await version(),
            },
        });
        const green = await prisma.option.findUniqueOrThrow({
            where: { code: 'paint-aurora-green' },
        });
        const rename = await admin('patch', `options/${green.id}`).send({
            code: 'paint-green',
        });
        expect(errorOf(rename).code).toBe(ErrorCode.CODE_IN_USE);
        const remove = await admin('delete', `options/${green.id}`);
        expect([remove.status, errorOf(remove).code]).toEqual([
            HttpStatus.CONFLICT,
            ErrorCode.CODE_IN_USE,
        ]);
        const trim = await admin(
            'patch',
            `trims/${ids['gt-launch-edition']}`,
        ).send({ code: 'gt-launch' });
        expect(errorOf(trim).code).toBe(ErrorCode.CODE_IN_USE);
    });

    it('Q-DI-05: build use alone blocks an option delete (no trim offers it, no rule names it)', async () => {
        const create = (code: string) =>
            admin('post', 'options')
                .send({
                    code,
                    categoryCode: 'paint',
                    name: code,
                    isDefault: false,
                    sortOrder: 50,
                })
                .expect(HttpStatus.CREATED);
        await create('paint-archive-grey');
        await create('paint-unused-grey');
        const [archived, unused] = await Promise.all(
            ['paint-archive-grey', 'paint-unused-grey'].map((code) =>
                prisma.option.findUniqueOrThrow({
                    where: { code },
                    include: {
                        _count: {
                            select: {
                                trims: true,
                                rulesAsSubject: true,
                                rulesAsTarget: true,
                            },
                        },
                    },
                }),
            ),
        );
        expect(archived._count).toEqual({
            trims: 0,
            rulesAsSubject: 0,
            rulesAsTarget: 0,
        });
        await prisma.build.create({
            data: {
                code: 'AV-3NM8RT4Z',
                trimId: ids['gt-launch-edition'],
                trimCode: 'gt-launch-edition',
                selectedOptionCodes: [],
                includedOptionCodes: ['paint-archive-grey'],
                basePrice: 1,
                optionsPrice: 0,
                totalPrice: 1,
                rulesVersion: await version(),
            },
        });

        const blocked = await admin('delete', `options/${archived.id}`);
        expect([blocked.status, errorOf(blocked).code]).toEqual([
            HttpStatus.CONFLICT,
            ErrorCode.CODE_IN_USE,
        ]);
        expect(errorOf(blocked).message).toBe(CODE_IN_USE_BY_BUILDS);
        expect(errorOf(blocked).details).toEqual({
            builds: true,
            assets: false,
        });
        await expect(
            prisma.option.findUnique({ where: { id: archived.id } }),
        ).resolves.not.toBeNull();

        await admin('delete', `options/${unused.id}`).expect(
            HttpStatus.NO_CONTENT,
        );
    });

    it('withdrawing an option is how a referenced code leaves a trim (E-31 delete bumps)', async () => {
        const green = await prisma.option.findUniqueOrThrow({
            where: { code: 'paint-aurora-green' },
        });
        const n = await version();
        await admin(
            'delete',
            `trims/${ids['gt-touring']}/options/${green.id}`,
        ).expect(HttpStatus.NO_CONTENT);
        expect(await version()).toBe(n + 1);
        const list = await admin('get', `trims/${ids['gt-touring']}/options`)
            .query({ limit: 100 })
            .expect(HttpStatus.OK);
        expect(
            dataOf<{ items: { optionCode: string }[] }>(list).items.map(
                (i) => i.optionCode,
            ),
        ).not.toContain('paint-aurora-green');
    });

    it('deletes: a category with options and a model with trims are CODE_IN_USE', async () => {
        const paint = await prisma.optionCategory.findUniqueOrThrow({
            where: { code: 'paint' },
        });
        const gt = await prisma.model.findUniqueOrThrow({
            where: { code: 'gt' },
        });
        const [category, model] = await Promise.all([
            admin('delete', `categories/${paint.id}`),
            admin('delete', `models/${gt.id}`),
        ]);
        expect([errorOf(category).code, errorOf(model).code]).toEqual([
            ErrorCode.CODE_IN_USE,
            ErrorCode.CODE_IN_USE,
        ]);
    });

    it('Q-DI-06: each Phase 4 §9 row bumps on its listed changes and stays on quiet ones', async () => {
        const gt = await prisma.model.findUniqueOrThrow({
            where: { code: 'gt' },
        });
        const pkg = await prisma.optionCategory.findUniqueOrThrow({
            where: { code: 'package' },
        });
        const green = await prisma.option.findUniqueOrThrow({
            where: { code: 'paint-aurora-green' },
        });
        const step = async (
            label: string,
            send: () => request.Test,
            delta: 0 | 1,
        ) => {
            const n = await version();
            const res = await send();
            expect({ label, status: res.status < 300 }).toEqual({
                label,
                status: true,
            });
            expect({ label, version: await version() }).toEqual({
                label,
                version: n + delta,
            });
            return res;
        };

        await step(
            'E-27 name is quiet',
            () => admin('patch', `models/${gt.id}`).send({ name: 'AVERO GT ' }),
            0,
        );
        await step(
            'E-27 status bumps',
            () => admin('patch', `models/${gt.id}`).send({ status: 'teaser' }),
            1,
        );
        await step(
            'E-27 status back bumps',
            () =>
                admin('patch', `models/${gt.id}`).send({
                    status: 'live',
                    name: gt.name,
                }),
            1,
        );
        const trim = await step(
            'E-28 create bumps',
            () =>
                admin('post', 'trims').send({
                    code: 'rs-test',
                    modelCode: 'rs',
                    name: 'Test',
                    basePrice: 1,
                    specs: {
                        powerKw: 1,
                        torqueNm: 1,
                        zeroTo100S: 1,
                        topSpeedKmh: 1,
                        weightKg: 1,
                        extras: {},
                    },
                    sortOrder: 9,
                }),
            1,
        );
        const trimId = (trim.body as { data: Write<{ id: string }> }).data.item
            .id;
        await step(
            'E-28 sortOrder is quiet',
            () => admin('patch', `trims/${trimId}`).send({ sortOrder: 8 }),
            0,
        );
        await step(
            'E-28 delete bumps',
            () => admin('delete', `trims/${trimId}`),
            1,
        );
        await step(
            'E-29 name is quiet',
            () =>
                admin('patch', `categories/${pkg.id}`).send({
                    name: 'Packages ',
                }),
            0,
        );
        await step(
            'E-29 sortOrder bumps',
            () =>
                admin('patch', `categories/${pkg.id}`).send({
                    sortOrder: pkg.sortOrder + 1,
                }),
            1,
        );
        await step(
            'E-29 restore bumps',
            () =>
                admin('patch', `categories/${pkg.id}`).send({
                    sortOrder: pkg.sortOrder,
                    name: pkg.name,
                }),
            1,
        );
        await step(
            'E-30 name is quiet',
            () =>
                admin('patch', `options/${green.id}`).send({ name: 'Aurora' }),
            0,
        );
        await step(
            'E-30 sortOrder bumps',
            () =>
                admin('patch', `options/${green.id}`).send({
                    sortOrder: green.sortOrder + 1,
                }),
            1,
        );
        const rule = await step(
            'E-32 create bumps',
            () =>
                admin('post', 'rules').send({
                    type: 'excludes',
                    optionCode: 'paint-aurora-green',
                    targetOptionCode: 'pkg-performance',
                    message: 'Not with Aurora Green.',
                }),
            1,
        );
        const ruleId = (rule.body as { data: Write<{ id: string }> }).data.item
            .id;
        await step(
            'E-32 update bumps',
            () =>
                admin('patch', `rules/${ruleId}`).send({ message: 'Changed.' }),
            1,
        );
        await step(
            'E-32 delete bumps',
            () => admin('delete', `rules/${ruleId}`),
            1,
        );
    });

    it('lists page with signed cursors and filters', async () => {
        const first = dataOf<{ items: { code: string }[]; nextCursor: string }>(
            await admin('get', 'options')
                .query({ limit: 2 })
                .expect(HttpStatus.OK),
        );
        const second = dataOf<{ items: { code: string }[] }>(
            await admin('get', 'options')
                .query({ limit: 2, cursor: first.nextCursor })
                .expect(HttpStatus.OK),
        );
        expect(first.items).toHaveLength(2);
        expect(second.items[0].code).not.toBe(first.items[1].code);
        const rules = dataOf<{ items: { type: string }[] }>(
            await admin('get', 'rules').query({ type: 'includes' }),
        );
        expect(rules.items.map((r) => r.type)).toEqual(['includes']);
    });
});
