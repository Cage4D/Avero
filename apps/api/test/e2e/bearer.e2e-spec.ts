import { HttpStatus } from '@nestjs/common';
import request from 'supertest';
import { PasswordUtil } from '../../src/lib/password.js';
import {
    ACCESS_COOKIE,
    ADMIN_AUTH_ROUTE,
} from '../../src/common/enums/auth.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import { API_PREFIX } from '../../src/openapi.js';

// Its own file: ConfigModule validates the environment once per module
// registry, so BEARER_AUTH_ENABLED needs a fresh one.
const SECRET = 'correct-horse-battery';
const AUTH = `/${API_PREFIX}/${ADMIN_AUTH_ROUTE}`;

/** App boot plus RSA keygen and cost-12 bcrypt hashes; slow on a busy machine. */
const BOOT_TIMEOUT_MS = 30_000;

describe('Admin auth with BEARER_AUTH_ENABLED (e2e)', () => {
    let ctx: TestAppContext;

    beforeAll(async () => {
        ctx = await bootTestApp({
            inMemory: true,
            env: { BEARER_AUTH_ENABLED: 'true' },
        });
        ctx.adminRepo!.seed({
            name: 'Tooling',
            email: 'tooling@example.com',
            passwordHash: await PasswordUtil.hash(SECRET),
        });
    }, BOOT_TIMEOUT_MS);

    afterAll(async () => {
        await ctx?.close();
    });

    it('accepts the access token as a Bearer header for tooling', async () => {
        const res = await request(ctx.httpServer)
            .post(`${AUTH}/login`)
            .set('Origin', 'http://localhost:3000')
            .send({ email: 'tooling@example.com', password: SECRET })
            .expect(HttpStatus.OK);
        const raw = res.headers['set-cookie'] as unknown as string[];
        const access = (
            raw.find((l) => l.startsWith(`${ACCESS_COOKIE}=`)) ?? ''
        )
            .slice(ACCESS_COOKIE.length + 1)
            .split(';')[0];

        await request(ctx.httpServer)
            .get(`${AUTH}/me`)
            .set('Authorization', `Bearer ${access}`)
            .expect(HttpStatus.OK);
    });
});
