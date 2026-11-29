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
const ROUTE = `/${API_PREFIX}/admin/assets/upload-token`;
const BOOT_TIMEOUT_MS = 30_000;

const VALID = {
    modelCode: 'gt',
    version: '2027.01.3',
    tier: 'desktop',
    fileName: 'gt-desktop.glb',
    bytes: 13_800_000,
};

const errorOf = (res: Response) => (res.body as ErrorEnvelope).error;
const pathsOf = (res: Response) =>
    (errorOf(res).details as { fields: { path: string }[] }).fields.map(
        (f) => f.path,
    );

/**
 * Database-free, with no BLOB_READ_WRITE_TOKEN (a local run): every case is
 * decided by guards, validation or the storage check before a row is read.
 * The happy path, model checks and the per-admin limit run on Postgres.
 */
describe('E-33 upload token request handling (e2e)', () => {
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
            env: { BLOB_READ_WRITE_TOKEN: undefined },
        });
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
        const line = (res.headers['set-cookie'] as unknown as string[]).find(
            (c) => c.startsWith(`${ACCESS_COOKIE}=`),
        );
        access = (line ?? '').slice(ACCESS_COOKIE.length + 1).split(';')[0];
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
        ['a version not YYYY.MM.N', { version: '2027.1.3' }, 'version'],
        ['month 13', { version: '2027.13.1' }, 'version'],
        ['release 0', { version: '2027.01.0' }, 'version'],
        ['an unknown tier', { tier: 'hero' }, 'tier'],
        ['bytes over 50 MB', { bytes: 52_428_801 }, 'bytes'],
        ['zero bytes', { bytes: 0 }, 'bytes'],
        ['a bad model code', { modelCode: 'GT!' }, 'modelCode'],
        [
            'a file name for another tier',
            { fileName: 'gt-mobile.glb' },
            'fileName',
        ],
        [
            'a path in the file name',
            { fileName: 'x/gt-desktop.glb' },
            'fileName',
        ],
        ['an unknown field', { overwrite: true }, 'overwrite'],
    ])('is 400 VALIDATION_FAILED for %s', async (_, change, path) => {
        const res = await post({ ...VALID, ...change });
        expect(res.status).toBe(HttpStatus.BAD_REQUEST);
        expect(errorOf(res).code).toBe(ErrorCode.VALIDATION_FAILED);
        expect(pathsOf(res)).toContain(path);
    });

    it('is 503 SERVICE_UNAVAILABLE locally when no store is configured', async () => {
        const res = await post(VALID);
        expect(res.status).toBe(HttpStatus.SERVICE_UNAVAILABLE);
        expect(errorOf(res).code).toBe(ErrorCode.SERVICE_UNAVAILABLE);
    });
});
