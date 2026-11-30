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
const BOOT_TIMEOUT_MS = 30_000;
const BASE = 'https://store123.public.blob.vercel-storage.com/gt/2027.01.3';

const errorOf = (res: Response) => (res.body as ErrorEnvelope).error;

/**
 * A local run with no BLOB_READ_WRITE_TOKEN. Its own file: AppModule's config
 * is read once per test file, so one file cannot boot with and without it.
 */
describe('E-34 without a store configured (e2e)', () => {
    let ctx: TestAppContext;

    beforeAll(async () => {
        ctx = await bootTestApp({
            inMemory: true,
            env: { BLOB_READ_WRITE_TOKEN: undefined },
        });
    }, BOOT_TIMEOUT_MS);
    afterAll(() => ctx.close());

    it('is 503 SERVICE_UNAVAILABLE', async () => {
        ctx.adminRepo!.seed({
            name: 'Editor',
            email: 'editor@example.com',
            passwordHash: await PasswordUtil.hash(SECRET),
        });
        const login = await request(ctx.httpServer)
            .post(`/${API_PREFIX}/${ADMIN_AUTH_ROUTE}/login`)
            .set('Origin', ORIGIN)
            .send({ email: 'editor@example.com', password: SECRET })
            .expect(HttpStatus.OK);
        const cookie = (login.headers['set-cookie'] as unknown as string[])
            .find((c) => c.startsWith(`${ACCESS_COOKIE}=`))
            ?.split(';')[0];

        const res = await request(ctx.httpServer)
            .post(`/${API_PREFIX}/admin/assets`)
            .set('Origin', ORIGIN)
            .set('Cookie', cookie ?? '')
            .send({
                modelCode: 'gt',
                version: '2027.01.3',
                files: {
                    desktop: { url: `${BASE}/gt-desktop.glb`, bytes: 1 },
                    mobile: { url: `${BASE}/gt-mobile.glb`, bytes: 1 },
                },
                environmentUrl: `${BASE}/gt-environment.hdr`,
            });
        expect(res.status).toBe(HttpStatus.SERVICE_UNAVAILABLE);
        expect(errorOf(res).code).toBe(ErrorCode.SERVICE_UNAVAILABLE);
    });
});
