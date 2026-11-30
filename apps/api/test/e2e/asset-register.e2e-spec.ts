import { HttpStatus } from '@nestjs/common';
import request, { type Response } from 'supertest';
import {
    ACCESS_COOKIE,
    ADMIN_AUTH_ROUTE,
} from '../../src/common/enums/auth.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import type { ErrorEnvelope } from '../../src/common/errors/app.exception.js';
import { PasswordUtil } from '../../src/lib/password.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';

const SECRET = 'correct-horse-battery';
const ORIGIN = 'http://localhost:3000';
const ROUTE = `/${API_PREFIX}/admin/assets`;
const BOOT_TIMEOUT_MS = 30_000;
const RW_TOKEN = 'vercel_blob_rw_Store123_secret';
const BASE = 'https://store123.public.blob.vercel-storage.com/gt/2027.01.3';

const VALID = {
    modelCode: 'gt',
    version: '2027.01.3',
    files: {
        desktop: { url: `${BASE}/gt-desktop.glb`, bytes: 13_800_000 },
        mobile: { url: `${BASE}/gt-mobile.glb`, bytes: 5_400_000 },
    },
    environmentUrl: `${BASE}/gt-environment.hdr`,
};

const errorOf = (res: Response) => (res.body as ErrorEnvelope).error;
const pathsOf = (res: Response) =>
    (errorOf(res).details as { fields: { path: string }[] }).fields.map(
        (f) => f.path,
    );

const login = async (ctx: TestAppContext) => {
    ctx.adminRepo!.seed({
        name: 'Editor',
        email: 'editor@example.com',
        passwordHash: await PasswordUtil.hash(SECRET),
    });
    const res = await request(ctx.httpServer)
        .post(`/${API_PREFIX}/${ADMIN_AUTH_ROUTE}/login`)
        .set('Origin', ORIGIN)
        .send({ email: 'editor@example.com', password: SECRET })
        .expect(HttpStatus.OK);
    const line = (res.headers['set-cookie'] as unknown as string[]).find((c) =>
        c.startsWith(`${ACCESS_COOKIE}=`),
    );
    return (line ?? '').slice(ACCESS_COOKIE.length + 1).split(';')[0];
};

/**
 * Database-free: every case is decided by guards, validation, the storage
 * check or the URL check before a row is read. The verdict, replay and
 * inserts run on Postgres in the integration suite.
 */
describe('E-34 asset registration request handling (e2e)', () => {
    describe('with a store configured', () => {
        let ctx: TestAppContext;
        let access: string;

        const post = (body: object, origin: string | null = ORIGIN) => {
            const call = request(ctx.httpServer)
                .post(ROUTE)
                .set('Cookie', `${ACCESS_COOKIE}=${access}`);
            return (origin ? call.set('Origin', origin) : call).send(body);
        };

        beforeAll(async () => {
            ctx = await bootTestApp({
                inMemory: true,
                env: { BLOB_READ_WRITE_TOKEN: RW_TOKEN },
            });
            access = await login(ctx);
        }, BOOT_TIMEOUT_MS);
        afterAll(() => ctx.close());

        it('is 401 without a session (Q-AZ-02)', async () => {
            const res = await request(ctx.httpServer)
                .post(ROUTE)
                .set('Origin', ORIGIN)
                .send(VALID);
            expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
        });

        it('is 403 from a foreign Origin or without one (Q-AZ-08)', async () => {
            expect((await post(VALID, 'https://evil.example')).status).toBe(
                HttpStatus.FORBIDDEN,
            );
            expect((await post(VALID, null)).status).toBe(HttpStatus.FORBIDDEN);
        });

        it.each([
            ['a bad version label', { version: '2027.1.3' }, 'version'],
            [
                'no mobile file',
                { files: { desktop: VALID.files.desktop } },
                'files.mobile',
            ],
            [
                'bytes over 50 MB',
                {
                    files: {
                        ...VALID.files,
                        desktop: {
                            url: VALID.files.desktop.url,
                            bytes: 52_428_801,
                        },
                    },
                },
                'files.desktop.bytes',
            ],
            ['an unknown field', { status: 'verified' }, 'status'],
        ])('is 400 VALIDATION_FAILED for %s', async (_, change, path) => {
            const res = await post({ ...VALID, ...change });
            expect(res.status).toBe(HttpStatus.BAD_REQUEST);
            expect(errorOf(res).code).toBe(ErrorCode.VALIDATION_FAILED);
            expect(pathsOf(res)).toContain(path);
        });

        it.each([
            [
                'another host',
                {
                    environmentUrl:
                        'https://evil.example/gt/2027.01.3/gt-environment.hdr',
                },
                'environmentUrl',
            ],
            [
                'the shared env path',
                {
                    environmentUrl:
                        'https://store123.public.blob.vercel-storage.com/env/studio-2k.hdr',
                },
                'environmentUrl',
            ],
            [
                'another version folder',
                {
                    files: {
                        ...VALID.files,
                        mobile: {
                            url: VALID.files.mobile.url.replace(
                                '2027.01.3',
                                '2027.01.2',
                            ),
                            bytes: 1,
                        },
                    },
                },
                'files.mobile.url',
            ],
            [
                'a query string',
                {
                    files: {
                        ...VALID.files,
                        desktop: {
                            url: `${VALID.files.desktop.url}?x=1`,
                            bytes: 1,
                        },
                    },
                },
                'files.desktop.url',
            ],
            [
                'a poster under another name',
                {
                    files: {
                        ...VALID.files,
                        poster: { url: `${BASE}/poster.webp`, bytes: 1 },
                    },
                },
                'files.poster.url',
            ],
        ])(
            'is 422 ASSET_URL_INVALID for %s (Q-SE-13)',
            async (_, change, field) => {
                const res = await post({ ...VALID, ...change });
                expect(res.status).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
                expect(errorOf(res)).toMatchObject({
                    code: ErrorCode.ASSET_URL_INVALID,
                    details: { field },
                });
            },
        );
    });
});
