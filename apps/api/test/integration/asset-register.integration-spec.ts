import { createHash } from 'node:crypto';
import { HttpStatus } from '@nestjs/common';
import { BlobNotFoundError, head, type HeadBlobResult } from '@vercel/blob';
import request, { type Response } from 'supertest';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { AssetStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../src/common/database/prisma.service.js';
import {
    ACCESS_COOKIE,
    ADMIN_AUTH_ROUTE,
} from '../../src/common/enums/auth.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import type { ErrorEnvelope } from '../../src/common/errors/app.exception.js';
import { PasswordUtil } from '../../src/lib/password.js';
import type {
    AdminAssetVersionDto,
    AssetManifestDto,
} from '../../src/modules/core/assets/dto/index.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import { glbWithVariants } from '../fixtures/glb.js';
import { startSeededPostgres } from './seeded-postgres.js';

// Storage is faked at its edges: Blob `head` and the public GET (fetch).
jest.mock('@vercel/blob', () => ({
    ...jest.requireActual<object>('@vercel/blob'),
    head: jest.fn(),
}));
const headOf = jest.mocked(head);

const SECRET = 'correct-horse-battery';
const ORIGIN = 'http://localhost:3000';
const API = `/${API_PREFIX}`;
const RW_TOKEN = 'vercel_blob_rw_store123_secret';
const HOST = 'https://store123.public.blob.vercel-storage.com';

const dataOf = <T>(res: Response) => (res.body as { data: T }).data;
const errorOf = (res: Response) => (res.body as ErrorEnvelope).error;
const sha256 = (bytes: Uint8Array) =>
    `sha256:${createHash('sha256').update(bytes).digest('hex')}`;

describe('E-34 asset registration against Postgres (integration)', () => {
    let pgContainer: StartedPostgreSqlContainer;
    let ctx: TestAppContext;
    let prisma: PrismaService;
    let access: string;
    let expected: string[];
    /** What the fake store holds, by URL. */
    const stored = new Map<string, { bytes: Uint8Array; type: string }>();

    const put = (path: string, bytes: Uint8Array, type: string) => {
        const url = `${HOST}/${path}`;
        stored.set(url, { bytes, type });
        return { url, bytes: bytes.byteLength };
    };

    /** Uploads one version's files and returns the E-34 body for them. */
    const upload = (
        version: string,
        variants: { desktop: string[]; mobile: string[] },
    ) => {
        const base = `gt/${version}`;
        return {
            modelCode: 'gt',
            version,
            files: {
                desktop: put(
                    `${base}/gt-desktop.glb`,
                    glbWithVariants(variants.desktop, 200_000),
                    'model/gltf-binary',
                ),
                mobile: put(
                    `${base}/gt-mobile.glb`,
                    glbWithVariants(variants.mobile, 50_000),
                    'model/gltf-binary',
                ),
                poster: put(
                    `${base}/gt-poster.webp`,
                    new Uint8Array(3000).fill(7),
                    'image/webp',
                ),
            },
            environmentUrl: put(
                `${base}/gt-environment.hdr`,
                new Uint8Array(100),
                'image/vnd.radiance',
            ).url,
        };
    };

    const register = (body: object) =>
        request(ctx.httpServer)
            .post(`${API}/admin/assets`)
            .set('Origin', ORIGIN)
            .set('Cookie', `${ACCESS_COOKIE}=${access}`)
            .send(body);

    const goLive = (id: string) =>
        request(ctx.httpServer)
            .patch(`${API}/admin/assets/${id}`)
            .set('Origin', ORIGIN)
            .set('Cookie', `${ACCESS_COOKIE}=${access}`)
            .send({ isLive: true });

    beforeAll(async () => {
        let databaseUrl: string;
        ({ container: pgContainer, databaseUrl } = await startSeededPostgres());
        ctx = await bootTestApp({
            inMemory: false,
            env: { DATABASE_URL: databaseUrl, BLOB_READ_WRITE_TOKEN: RW_TOKEN },
        });
        prisma = ctx.app.get(PrismaService);
        await prisma.adminUser.create({
            data: {
                email: 'cage@example.com',
                name: 'Cage',
                passwordHash: await PasswordUtil.hash(SECRET),
            },
        });
        const res = await request(ctx.httpServer)
            .post(`${API}/${ADMIN_AUTH_ROUTE}/login`)
            .set('Origin', ORIGIN)
            .send({ email: 'cage@example.com', password: SECRET })
            .expect(HttpStatus.OK);
        const cookies = res.headers['set-cookie'] as unknown as string[];
        const line = cookies.find((c) => c.startsWith(`${ACCESS_COOKIE}=`));
        access = (line ?? '').slice(ACCESS_COOKIE.length + 1).split(';')[0];

        const options = await prisma.option.findMany({
            where: {
                category: { rendersIn3d: true },
                trims: { some: { trim: { model: { code: 'gt' } } } },
            },
            select: { code: true },
            orderBy: { code: 'asc' },
        });
        expected = options.map((o) => o.code);
    });

    beforeEach(() => {
        headOf.mockImplementation((url) => {
            const file = stored.get(String(url));
            if (!file) return Promise.reject(new BlobNotFoundError());
            return Promise.resolve({
                size: file.bytes.byteLength,
                contentType: file.type,
            } as HeadBlobResult);
        });
        jest.spyOn(globalThis, 'fetch').mockImplementation((input) => {
            const url = input instanceof Request ? input.url : input.toString();
            const file = stored.get(url);
            return Promise.resolve(
                file
                    ? new Response(file.bytes.slice())
                    : new Response('missing', { status: 404 }),
            );
        });
    });

    afterEach(() => jest.restoreAllMocks());

    afterAll(async () => {
        await ctx?.close();
        await pgContainer?.stop();
    });

    it('counts only 3D-rendered categories: package is off after the migration and seed', async () => {
        await expect(
            prisma.optionCategory.findUniqueOrThrow({
                where: { code: 'package' },
                select: { rendersIn3d: true },
            }),
        ).resolves.toEqual({ rendersIn3d: false });
        expect(expected.length).toBeGreaterThan(0);
        expect(expected.some((code) => code.startsWith('pkg-'))).toBe(false);
    });

    describe('a complete export', () => {
        let body: ReturnType<typeof upload>;
        let id: string;

        beforeAll(() => {
            body = upload('2027.02.1', { desktop: expected, mobile: expected });
        });

        it('is recorded verified with hashed files (201), and can go live', async () => {
            const res = await register(body).expect(HttpStatus.CREATED);
            const version = dataOf<AdminAssetVersionDto>(res);
            id = version.id;
            expect(version).toMatchObject({
                model: 'gt',
                version: '2027.02.1',
                status: AssetStatus.verified,
                isLive: false,
                variants: expected,
                missingCodes: [],
                extraVariants: [],
                warnings: [],
            });
            expect(version.files).toEqual(
                (['desktop', 'mobile', 'poster'] as const).map((tier) => ({
                    tier,
                    url: body.files[tier].url,
                    bytes: body.files[tier].bytes,
                    checksum: sha256(stored.get(body.files[tier].url)!.bytes),
                })),
            );

            await goLive(id).expect(HttpStatus.OK);
            const manifest = await request(ctx.httpServer)
                .get(`${API}/models/gt/assets`)
                .expect(HttpStatus.OK);
            expect(dataOf<AssetManifestDto>(manifest)).toMatchObject({
                version: '2027.02.1',
                environment: body.environmentUrl,
                tiers: {
                    desktop: { contentType: 'model/gltf-binary' },
                    poster: { contentType: 'image/webp' },
                },
            });
        });

        it('answers an identical replay with the same version (200)', async () => {
            const res = await register(body).expect(HttpStatus.OK);
            expect(dataOf<AdminAssetVersionDto>(res).id).toBe(id);
            await expect(
                prisma.assetVersion.count({ where: { version: '2027.02.1' } }),
            ).resolves.toBe(1);
        });

        it('is 409 VERSION_TAKEN for the same label with other files', async () => {
            const res = await register({
                ...body,
                files: {
                    desktop: body.files.desktop,
                    mobile: body.files.mobile,
                },
            }).expect(HttpStatus.CONFLICT);
            expect(errorOf(res).code).toBe(ErrorCode.VERSION_TAKEN);
        });
    });

    it('records a version missing codes as rejected (OD-05), which cannot go live', async () => {
        const [first, ...rest] = expected;
        const body = upload('2027.02.2', { desktop: expected, mobile: rest });
        const res = await register(body).expect(HttpStatus.CREATED);
        const version = dataOf<AdminAssetVersionDto>(res);
        expect(version).toMatchObject({
            status: AssetStatus.rejected,
            variants: rest,
            missingCodes: [first],
            warnings: [{ code: 'TIER_VARIANT_MISMATCH' }],
        });
        const live = await goLive(version.id).expect(
            HttpStatus.UNPROCESSABLE_ENTITY,
        );
        expect(errorOf(live).code).toBe(ErrorCode.ASSET_NOT_VERIFIED);
    });

    it('is 422 ASSET_FILE_MISSING when a file was never uploaded, and stores nothing', async () => {
        const body = upload('2027.02.3', {
            desktop: expected,
            mobile: expected,
        });
        stored.delete(body.files.mobile.url);
        const res = await register(body).expect(
            HttpStatus.UNPROCESSABLE_ENTITY,
        );
        expect(errorOf(res)).toMatchObject({
            code: ErrorCode.ASSET_FILE_MISSING,
            details: { tier: 'mobile' },
        });
        await expect(
            prisma.assetVersion.count({ where: { version: '2027.02.3' } }),
        ).resolves.toBe(0);
    });

    it('is 422 ASSET_INVALID for a desktop file that is not a GLB', async () => {
        const body = upload('2027.02.4', {
            desktop: expected,
            mobile: expected,
        });
        body.files.desktop = put(
            'gt/2027.02.4/gt-desktop.glb',
            new TextEncoder().encode('definitely not a glTF binary file'),
            'model/gltf-binary',
        );
        const res = await register(body).expect(
            HttpStatus.UNPROCESSABLE_ENTITY,
        );
        expect(errorOf(res)).toMatchObject({
            code: ErrorCode.ASSET_INVALID,
            details: { tier: 'desktop' },
        });
    });

    it('allows only verified and rejected in the database', async () => {
        const rows = await prisma.$queryRaw<{ value: string }[]>`
            SELECT unnest(enum_range(NULL::"AssetStatus"))::text AS value`;
        expect(rows.map((r) => r.value)).toEqual(['verified', 'rejected']);
    });
});
