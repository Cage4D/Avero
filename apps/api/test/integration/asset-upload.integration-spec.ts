import { HttpStatus } from '@nestjs/common';
import { issueSignedToken } from '@vercel/blob';
import request, { type Response } from 'supertest';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { AssetStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../src/common/database/prisma.service.js';
import {
    ACCESS_COOKIE,
    ADMIN_AUTH_ROUTE,
} from '../../src/common/enums/auth.js';
import { NO_STORE } from '../../src/common/enums/cache.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import {
    RATE_LIMIT_POLICIES,
    RateLimitPolicy,
} from '../../src/common/enums/rate-limits.js';
import type { ErrorEnvelope } from '../../src/common/errors/app.exception.js';
import { PasswordUtil } from '../../src/lib/password.js';
import type { UploadTokenDto } from '../../src/modules/core/assets/dto/index.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import { createAssetVersion } from './asset-fixtures.js';
import { startSeededPostgres } from './seeded-postgres.js';

// Only the Blob API call is replaced; BlobClient and presignUrl run for real.
jest.mock('@vercel/blob', () => ({
    ...jest.requireActual<object>('@vercel/blob'),
    issueSignedToken: jest.fn(),
}));
const issue = jest.mocked(issueSignedToken);

const SECRET = 'correct-horse-battery';
const ORIGIN = 'http://localhost:3000';
const API = `/${API_PREFIX}`;
const RW_TOKEN = 'vercel_blob_rw_store123_secret';
const FIFTEEN_MINUTES_MS = 15 * 60_000;
const UPLOAD = RATE_LIMIT_POLICIES[RateLimitPolicy.ASSET_UPLOAD_TOKEN];

const BODY = {
    modelCode: 'gt',
    version: '2027.01.3',
    tier: 'desktop',
    fileName: 'gt-desktop.glb',
    bytes: 13_800_000,
};

const dataOf = <T>(res: Response) => (res.body as { data: T }).data;
const errorOf = (res: Response) => (res.body as ErrorEnvelope).error;

describe('E-33 upload token against Postgres (integration)', () => {
    let pgContainer: StartedPostgreSqlContainer;
    let ctx: TestAppContext;
    let prisma: PrismaService;

    const login = async (email: string) => {
        await prisma.adminUser.create({
            data: {
                email,
                name: email,
                passwordHash: await PasswordUtil.hash(SECRET),
            },
        });
        const res = await request(ctx.httpServer)
            .post(`${API}/${ADMIN_AUTH_ROUTE}/login`)
            .set('Origin', ORIGIN)
            .send({ email, password: SECRET })
            .expect(HttpStatus.OK);
        const cookies = res.headers['set-cookie'] as unknown as string[];
        const line = cookies.find((c) => c.startsWith(`${ACCESS_COOKIE}=`));
        return (line ?? '').slice(ACCESS_COOKIE.length + 1).split(';')[0];
    };

    const token = (access: string, body: object = BODY) =>
        request(ctx.httpServer)
            .post(`${API}/admin/assets/upload-token`)
            .set('Origin', ORIGIN)
            .set('Cookie', `${ACCESS_COOKIE}=${access}`)
            .send(body);

    beforeAll(async () => {
        let databaseUrl: string;
        ({ container: pgContainer, databaseUrl } = await startSeededPostgres());
        ctx = await bootTestApp({
            inMemory: false,
            env: { DATABASE_URL: databaseUrl, BLOB_READ_WRITE_TOKEN: RW_TOKEN },
        });
        prisma = ctx.app.get(PrismaService);
    });

    beforeEach(() => {
        issue.mockClear();
        issue.mockImplementation((options) => {
            const validUntil = options?.validUntil ?? 0;
            const payload = {
                storeId: 'store123',
                ownerId: 'owner',
                pathname: options?.pathname,
                operations: options?.operations,
                validUntil,
                iat: validUntil - FIFTEEN_MINUTES_MS,
            };
            return Promise.resolve({
                delegationToken: `${Buffer.from(JSON.stringify(payload)).toString('base64url')}.sig`,
                clientSigningToken: 'client-signing-secret',
                validUntil,
            });
        });
    });

    afterAll(async () => {
        await ctx?.close();
        await pgContainer?.stop();
    });

    describe('one admin', () => {
        let access: string;

        beforeAll(async () => {
            access = await login('cage@example.com');
            const admin = await prisma.adminUser.findUniqueOrThrow({
                where: { email: 'cage@example.com' },
            });
            await createAssetVersion(prisma, {
                modelCode: 'gt',
                version: '2027.01.1',
                status: AssetStatus.verified,
                createdById: admin.id,
                createdAt: new Date(),
            });
        });

        it('returns a presigned PUT URL for exactly <model>/<version>/<file>, 15 minutes, no-store', async () => {
            const before = Date.now();
            const res = await token(access).expect(HttpStatus.OK);
            const data = dataOf<UploadTokenDto & { expiresAt: string }>(res);

            expect(data).toMatchObject({
                pathname: 'gt/2027.01.3/gt-desktop.glb',
                method: 'PUT',
                maxBytes: 52_428_800,
                allowedContentTypes: ['model/gltf-binary'],
            });
            const url = new URL(data.uploadUrl);
            expect(url.searchParams.get('pathname')).toBe(data.pathname);
            expect(url.searchParams.get('vercel-blob-allow-overwrite')).toBe(
                'false',
            );
            expect(url.searchParams.get('vercel-blob-signature')).toEqual(
                expect.any(String),
            );
            const expires = Date.parse(data.expiresAt) - before;
            expect(expires).toBeGreaterThanOrEqual(FIFTEEN_MINUTES_MS - 1_000);
            expect(expires).toBeLessThanOrEqual(FIFTEEN_MINUTES_MS + 5_000);
            expect(res.headers['cache-control']).toBe(NO_STORE);
            expect(issue).toHaveBeenCalledWith(
                expect.objectContaining({
                    token: RW_TOKEN,
                    pathname: 'gt/2027.01.3/gt-desktop.glb',
                    operations: ['put'],
                }),
            );
        });

        it('is 409 VERSION_TAKEN for a label the model already has', async () => {
            const res = await token(access, {
                ...BODY,
                version: '2027.01.1',
            }).expect(HttpStatus.CONFLICT);
            expect(errorOf(res).code).toBe(ErrorCode.VERSION_TAKEN);
            expect(issue).not.toHaveBeenCalled();
        });

        it('is 404 MODEL_NOT_FOUND for an unknown model and 409 for a teaser', async () => {
            const unknown = await token(access, {
                ...BODY,
                modelCode: 'zz',
                fileName: 'zz-desktop.glb',
            }).expect(HttpStatus.NOT_FOUND);
            expect(errorOf(unknown).code).toBe(ErrorCode.MODEL_NOT_FOUND);

            const teaser = await token(access, {
                ...BODY,
                modelCode: 'rs',
                fileName: 'rs-desktop.glb',
            }).expect(HttpStatus.CONFLICT);
            expect(errorOf(teaser).code).toBe(ErrorCode.MODEL_NOT_CONFIGURABLE);
        });
    });

    describe('60 per hour per admin (S-19; Q-SE-04 extended to E-33)', () => {
        it('refuses the 61st call with 429 and headers, while another admin is unaffected', async () => {
            const busy = await login('busy@example.com');
            for (let i = 0; i < UPLOAD.limit; i++) {
                await token(busy).expect(HttpStatus.OK);
            }
            const blocked = await token(busy).expect(
                HttpStatus.TOO_MANY_REQUESTS,
            );
            expect(errorOf(blocked).code).toBe(ErrorCode.RATE_LIMITED);
            expect(blocked.headers['x-ratelimit-limit']).toBe(
                String(UPLOAD.limit),
            );
            expect(blocked.headers['retry-after']).toBeDefined();

            const other = await login('other@example.com');
            await token(other).expect(HttpStatus.OK);
        });
    });
});
