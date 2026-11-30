import { HttpStatus } from '@nestjs/common';
import request, { type Response } from 'supertest';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { AssetStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../src/common/database/prisma.service.js';
import {
    ACCESS_COOKIE,
    ADMIN_AUTH_ROUTE,
} from '../../src/common/enums/auth.js';
import {
    CACHE_CLASSES,
    CACHE_CONTROL_HEADER,
    ETAG_HEADER,
    NO_STORE,
} from '../../src/common/enums/cache.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import type { ErrorEnvelope } from '../../src/common/errors/app.exception.js';
import { PasswordUtil } from '../../src/lib/password.js';
import type {
    AdminAssetVersionDto,
    AssetManifestDto,
    AssetVersionPageDto,
} from '../../src/modules/core/assets/dto/index.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import { createAssetVersion } from './asset-fixtures.js';
import { startSeededPostgres } from './seeded-postgres.js';

const SECRET = 'correct-horse-battery';
const ORIGIN = 'http://localhost:3000';
const API = `/${API_PREFIX}`;
const T0 = Date.parse('2026-11-01T00:00:00.000Z');
const at = (minutes: number) => new Date(T0 + minutes * 60_000);

const dataOf = <T>(res: Response) => (res.body as { data: T }).data;
const errorOf = (res: Response) => (res.body as ErrorEnvelope).error;

describe('3D assets: E-04 manifest, E-35 list, E-36 go-live (integration)', () => {
    let pgContainer: StartedPostgreSqlContainer;
    let ctx: TestAppContext;
    let prisma: PrismaService;
    let adminId: string;
    let access: string;
    const ids: Record<string, string> = {};

    const manifest = (code = 'gt') =>
        request(ctx.httpServer).get(`${API}/models/${code}/assets`);
    const goLive = (id: string, body: object = { isLive: true }) =>
        request(ctx.httpServer)
            .patch(`${API}/admin/assets/${id}`)
            .set('Origin', ORIGIN)
            .set('Cookie', `${ACCESS_COOKIE}=${access}`)
            .send(body);
    const list = (query: Record<string, string | number>) =>
        request(ctx.httpServer)
            .get(`${API}/admin/assets`)
            .query(query)
            .set('Cookie', `${ACCESS_COOKIE}=${access}`);
    const liveVersions = () =>
        prisma.assetVersion.findMany({
            where: { model: { code: 'gt' }, isLive: true },
            select: { version: true },
        });

    beforeAll(async () => {
        let databaseUrl: string;
        ({ container: pgContainer, databaseUrl } = await startSeededPostgres());
        ctx = await bootTestApp({
            inMemory: false,
            env: { DATABASE_URL: databaseUrl },
        });
        prisma = ctx.app.get(PrismaService);
        const admin = await prisma.adminUser.create({
            data: {
                email: 'cage@example.com',
                name: 'Cage',
                passwordHash: await PasswordUtil.hash(SECRET),
            },
        });
        adminId = admin.id;

        const res = await request(ctx.httpServer)
            .post(`${API}/${ADMIN_AUTH_ROUTE}/login`)
            .set('Origin', ORIGIN)
            .send({ email: 'cage@example.com', password: SECRET })
            .expect(HttpStatus.OK);
        const cookies = res.headers['set-cookie'] as unknown as string[];
        const line = cookies.find((c) => c.startsWith(`${ACCESS_COOKIE}=`));
        access = (line ?? '').slice(ACCESS_COOKIE.length + 1).split(';')[0];

        const versions: [string, AssetStatus, number][] = [
            ['2027.01.1', AssetStatus.verified, 1],
            ['2027.01.2', AssetStatus.verified, 2],
            ['2027.01.3', AssetStatus.rejected, 3],
            // Same createdAt: the id breaks the tie in E-35's order.
            ['2027.02.1', AssetStatus.verified, 4],
            ['2027.02.2', AssetStatus.verified, 4],
        ];
        for (const [version, status, minute] of versions) {
            const created = await createAssetVersion(prisma, {
                modelCode: 'gt',
                version,
                status,
                createdById: adminId,
                createdAt: at(minute),
            });
            ids[version] = created.id;
        }
    });

    afterAll(async () => {
        await ctx?.close();
        await pgContainer?.stop();
    });

    describe('before any go-live', () => {
        it('answers 404 ASSET_NOT_PUBLISHED, 404 MODEL_NOT_FOUND and 409 for a teaser (Q-RE-20)', async () => {
            const none = await manifest().expect(HttpStatus.NOT_FOUND);
            expect(errorOf(none).code).toBe(ErrorCode.ASSET_NOT_PUBLISHED);
            const unknown = await manifest('zz').expect(HttpStatus.NOT_FOUND);
            expect(errorOf(unknown).code).toBe(ErrorCode.MODEL_NOT_FOUND);
            const teaser = await manifest('rs').expect(HttpStatus.CONFLICT);
            expect(errorOf(teaser).code).toBe(ErrorCode.MODEL_NOT_CONFIGURABLE);
        });
    });

    describe('E-36 go-live and E-04', () => {
        let firstEtag: string;

        it('goes live, then serves the manifest with the manifest class and ETag (Q-CA-01, Q-CA-02)', async () => {
            const live = await goLive(ids['2027.01.1']).expect(HttpStatus.OK);
            expect(dataOf<AdminAssetVersionDto>(live)).toMatchObject({
                id: ids['2027.01.1'],
                model: 'gt',
                isLive: true,
            });
            expect(live.headers[CACHE_CONTROL_HEADER.toLowerCase()]).toBe(
                NO_STORE,
            );

            const res = await manifest().expect(HttpStatus.OK);
            expect(dataOf<AssetManifestDto>(res)).toEqual({
                model: 'gt',
                version: '2027.01.1',
                tiers: {
                    desktop: {
                        url: 'https://cdn.avero.example/gt/2027.01.1/gt-desktop.glb',
                        bytes: 13_800_000,
                        contentType: 'model/gltf-binary',
                    },
                    mobile: {
                        url: 'https://cdn.avero.example/gt/2027.01.1/gt-mobile.glb',
                        bytes: 5_400_000,
                        contentType: 'model/gltf-binary',
                    },
                    poster: {
                        url: 'https://cdn.avero.example/gt/2027.01.1/gt-poster.mp4',
                        bytes: 2_600_000,
                        contentType: 'video/mp4',
                    },
                },
                environment: 'https://cdn.avero.example/env/studio-2k.hdr',
                variants: ['paint-obsidian-black', 'wheel-21-forged-graphite'],
            });
            expect(res.headers[CACHE_CONTROL_HEADER.toLowerCase()]).toBe(
                CACHE_CLASSES.manifest,
            );
            firstEtag = String(res.headers[ETAG_HEADER.toLowerCase()]);
            expect(firstEtag).toMatch(/^W\/".+"$/);

            await manifest()
                .set('If-None-Match', firstEtag)
                .expect(HttpStatus.NOT_MODIFIED);
        });

        it('switching live unsets the previous version and changes the ETag (INV-08, Q-CA-04)', async () => {
            await goLive(ids['2027.01.2']).expect(HttpStatus.OK);
            await expect(liveVersions()).resolves.toEqual([
                { version: '2027.01.2' },
            ]);

            const res = await manifest()
                .set('If-None-Match', firstEtag)
                .expect(HttpStatus.OK);
            expect(dataOf<AssetManifestDto>(res).version).toBe('2027.01.2');
            expect(res.headers[ETAG_HEADER.toLowerCase()]).not.toBe(firstEtag);
        });

        it('repeating a go-live changes nothing', async () => {
            const before = await prisma.assetVersion.findUniqueOrThrow({
                where: { id: ids['2027.01.2'] },
            });
            await goLive(ids['2027.01.2']).expect(HttpStatus.OK);
            const after = await prisma.assetVersion.findUniqueOrThrow({
                where: { id: ids['2027.01.2'] },
            });
            expect(after.liveAt).toEqual(before.liveAt);
        });

        it('rolls back by choosing an older version, which restores its ETag', async () => {
            await goLive(ids['2027.01.1']).expect(HttpStatus.OK);
            const res = await manifest().expect(HttpStatus.OK);
            expect(res.headers[ETAG_HEADER.toLowerCase()]).toBe(firstEtag);
        });

        it('refuses a rejected version (422), an unknown id (404), isLive false (400) and a missing Origin (403)', async () => {
            const rejected = await goLive(ids['2027.01.3']).expect(
                HttpStatus.UNPROCESSABLE_ENTITY,
            );
            expect(errorOf(rejected).code).toBe(ErrorCode.ASSET_NOT_VERIFIED);
            const unknown = await goLive('nosuchversion').expect(
                HttpStatus.NOT_FOUND,
            );
            expect(errorOf(unknown).code).toBe(ErrorCode.RESOURCE_NOT_FOUND);
            await goLive(ids['2027.01.2'], { isLive: false }).expect(
                HttpStatus.BAD_REQUEST,
            );
            await request(ctx.httpServer)
                .patch(`${API}/admin/assets/${ids['2027.01.2']}`)
                .set('Cookie', `${ACCESS_COOKIE}=${access}`)
                .send({ isLive: true })
                .expect(HttpStatus.FORBIDDEN);
            await expect(liveVersions()).resolves.toEqual([
                { version: '2027.01.1' },
            ]);
        });

        it('leaves exactly one live version after two concurrent go-lives (INV-08)', async () => {
            const [a, b] = await Promise.all([
                goLive(ids['2027.02.1']),
                goLive(ids['2027.02.2']),
            ]);
            expect([a.status, b.status]).toEqual([
                HttpStatus.OK,
                HttpStatus.OK,
            ]);
            const live = await liveVersions();
            expect(live).toHaveLength(1);
            expect(['2027.02.1', '2027.02.2']).toContain(live[0].version);
        });

        it('has the partial unique index refuse a second live row', async () => {
            const other = await prisma.assetVersion.findFirstOrThrow({
                where: {
                    model: { code: 'gt' },
                    isLive: false,
                    status: 'verified',
                },
            });
            await expect(
                prisma.assetVersion.update({
                    where: { id: other.id },
                    data: { isLive: true },
                }),
            ).rejects.toMatchObject({ code: 'P2002' });
        });
    });

    describe('E-35 list', () => {
        it('pages newest first, ties broken by id, until nextCursor is null', async () => {
            const expected = await prisma.assetVersion.findMany({
                where: { model: { code: 'gt' } },
                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                select: { id: true },
            });
            const seen: string[] = [];
            let cursor: string | null = null;
            do {
                const res: Response = await list({
                    modelCode: 'gt',
                    limit: 2,
                    ...(cursor && { cursor }),
                }).expect(HttpStatus.OK);
                const page = dataOf<AssetVersionPageDto>(res);
                expect(page.items.length).toBeLessThanOrEqual(2);
                seen.push(...page.items.map((i) => i.id));
                cursor = page.nextCursor;
                expect(res.headers[CACHE_CONTROL_HEADER.toLowerCase()]).toBe(
                    NO_STORE,
                );
            } while (cursor);

            expect(seen).toEqual(expected.map((v) => v.id));
        });

        it('returns items in the E-34 shape', async () => {
            const res = await list({ modelCode: 'gt', limit: 1 }).expect(
                HttpStatus.OK,
            );
            const [item] = dataOf<AssetVersionPageDto>(res).items;
            expect(Object.keys(item).sort()).toEqual(
                [
                    'extraVariants',
                    'files',
                    'id',
                    'isLive',
                    'missingCodes',
                    'model',
                    'status',
                    'variants',
                    'version',
                    'warnings',
                ].sort(),
            );
            expect(item.files.map((f) => f.tier)).toEqual([
                'desktop',
                'mobile',
                'poster',
            ]);
        });

        it('returns an empty page for a model with no versions', async () => {
            const res = await list({ modelCode: 'x' }).expect(HttpStatus.OK);
            expect(dataOf<AssetVersionPageDto>(res)).toEqual({
                items: [],
                nextCursor: null,
            });
        });

        it('answers 400 for a tampered cursor or a missing modelCode, 401 without a session', async () => {
            const tampered = await list({
                modelCode: 'gt',
                cursor: 'abc',
            }).expect(HttpStatus.BAD_REQUEST);
            expect(errorOf(tampered).code).toBe(ErrorCode.VALIDATION_FAILED);
            await list({ limit: 2 }).expect(HttpStatus.BAD_REQUEST);
            await list({ modelCode: 'gt', limit: 101 }).expect(
                HttpStatus.BAD_REQUEST,
            );
            await request(ctx.httpServer)
                .get(`${API}/admin/assets`)
                .query({ modelCode: 'gt' })
                .expect(HttpStatus.UNAUTHORIZED);
        });
    });
});
