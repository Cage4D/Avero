import { HttpStatus } from '@nestjs/common';
import request, { type Response } from 'supertest';
import { AdminRole, AdminStatus } from '../../generated/prisma/enums.js';
import { PasswordUtil } from '../../src/lib/password.js';
import {
    ACCESS_COOKIE,
    ADMIN_AUTH_ROUTE,
    REFRESH_COOKIE,
} from '../../src/common/enums/auth.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import { API_PREFIX } from '../../src/openapi.js';

interface Envelope<T> {
    statusCode: number;
    message: string;
    data: T;
}

interface SessionData {
    admin: { id: string; email: string; name: string; role: AdminRole };
}

const SECRET = 'correct-horse-battery';
const ORIGIN = 'http://localhost:3000';
const AUTH = `/${API_PREFIX}/${ADMIN_AUTH_ROUTE}`;
const ACCESS_TTL_MS = 900_000;

/** Set-Cookie headers keyed by cookie name: value plus raw attributes. */
const setCookies = (res: Response) => {
    const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
    return Object.fromEntries(
        (raw ?? []).map((line) => {
            const [pair, ...attrs] = line.split('; ');
            const [name, ...value] = pair.split('=');
            return [name, { value: value.join('='), attrs, line }];
        }),
    );
};

/** App boot plus RSA keygen and cost-12 bcrypt hashes; slow on a busy machine. */
const BOOT_TIMEOUT_MS = 30_000;

describe('Admin auth over HTTP (e2e)', () => {
    let ctx: TestAppContext;
    let adminId: string;
    // Login allows 10 requests a minute per IP, and the throttler runs before
    // OriginGuard, so this suite keeps its login count under that.
    let validAccess: string;

    const login = (email = 'admin@example.com', password = SECRET) =>
        request(ctx.httpServer)
            .post(`${AUTH}/login`)
            .set('Origin', ORIGIN)
            .send({ email, password });

    const me = (accessToken: string) =>
        request(ctx.httpServer)
            .get(`${AUTH}/me`)
            .set('Cookie', `${ACCESS_COOKIE}=${accessToken}`);

    const refresh = (refreshToken: string) =>
        request(ctx.httpServer)
            .post(`${AUTH}/refresh`)
            .set('Origin', ORIGIN)
            .set('Cookie', `${REFRESH_COOKIE}=${refreshToken}`);

    const tokensOf = (res: Response) => {
        const cookies = setCookies(res);
        return {
            access: cookies[ACCESS_COOKIE].value,
            refresh: cookies[REFRESH_COOKIE].value,
        };
    };

    beforeAll(async () => {
        ctx = await bootTestApp({ inMemory: true });
        const passwordHash = await PasswordUtil.hash(SECRET);
        adminId = ctx.adminRepo!.seed({
            name: 'Grace Hopper',
            email: 'admin@example.com',
            passwordHash,
        }).id;
        ctx.adminRepo!.seed({
            name: 'Former Admin',
            email: 'former@example.com',
            passwordHash,
            status: AdminStatus.disabled,
        });
    }, BOOT_TIMEOUT_MS);

    afterEach(() => jest.useRealTimers());

    afterAll(async () => {
        await ctx?.close();
    });

    it('wraps GET /health in the envelope and sends security headers', async () => {
        const res = await request(ctx.httpServer)
            .get(`/${API_PREFIX}/health`)
            .expect(HttpStatus.OK);
        expect((res.body as Envelope<{ status: string }>).data).toMatchObject({
            status: 'ok',
        });
        expect(res.headers['x-content-type-options']).toBe('nosniff');
        expect(res.headers['x-powered-by']).toBeUndefined();
    });

    // helmet() takes no environment-dependent options, so one run covers every APP_ENV.
    it('Q-SE-07: sends HSTS, framing, referrer and opener policies on every response', async () => {
        const res = await request(ctx.httpServer).get(`/${API_PREFIX}/health`);
        expect(res.headers['strict-transport-security']).toMatch(
            /max-age=\d{7,}; includeSubDomains/,
        );
        expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
        expect(res.headers['content-security-policy']).toContain(
            "frame-ancestors 'self'",
        );
        expect(res.headers['referrer-policy']).toBe('no-referrer');
        expect(res.headers['cross-origin-opener-policy']).toBe('same-origin');
    });

    it('E-12 sets both cookies with the I-02 attributes and no token in the body', async () => {
        const res = await login('Admin@Example.com').expect(HttpStatus.OK);
        const body = (res.body as Envelope<SessionData>).data;
        expect(body).toEqual({
            admin: {
                id: adminId,
                email: 'admin@example.com',
                name: 'Grace Hopper',
                role: AdminRole.admin,
            },
        });
        expect(JSON.stringify(res.body)).not.toContain('Token');

        const cookies = setCookies(res);
        expect(cookies[ACCESS_COOKIE].attrs).toEqual(
            expect.arrayContaining([
                'Max-Age=900',
                'Path=/',
                'HttpOnly',
                'SameSite=Lax',
            ]),
        );
        expect(cookies[REFRESH_COOKIE].attrs).toEqual(
            expect.arrayContaining([
                'Max-Age=604800',
                `Path=${AUTH}`,
                'HttpOnly',
                'SameSite=Lax',
            ]),
        );
        // APP_ENV=local: no Domain, no Secure (plain http).
        for (const { line } of Object.values(cookies)) {
            expect(line).not.toMatch(/Domain=|Secure/);
        }
        expect(ctx.adminRepo!.get(adminId)?.lastLoginAt).toBeInstanceOf(Date);
    });

    it('E-15 returns the admin for a valid access cookie', async () => {
        validAccess = tokensOf(await login().expect(HttpStatus.OK)).access;
        const res = await me(validAccess).expect(HttpStatus.OK);
        expect((res.body as Envelope<SessionData>).data.admin.id).toBe(adminId);
    });

    it('Q-AZ-02: no cookie or a forged one is UNAUTHORIZED', async () => {
        await request(ctx.httpServer)
            .get(`${AUTH}/me`)
            .expect(HttpStatus.UNAUTHORIZED);
        await me('not-a-jwt').expect(HttpStatus.UNAUTHORIZED);
    });

    it('Q-AZ-03: an expired access token is UNAUTHORIZED, and refresh restores access', async () => {
        const start = Date.now();
        const tokens = tokensOf(await login().expect(HttpStatus.OK));

        // Fake only Date: real timers keep HTTP and the throttler working.
        jest.useFakeTimers({
            now: start + ACCESS_TTL_MS + 60_000,
            doNotFake: [
                'hrtime',
                'nextTick',
                'performance',
                'queueMicrotask',
                'setImmediate',
                'clearImmediate',
                'setInterval',
                'clearInterval',
                'setTimeout',
                'clearTimeout',
            ],
        });
        await me(tokens.access).expect(HttpStatus.UNAUTHORIZED);

        const rotated = await refresh(tokens.refresh).expect(HttpStatus.OK);
        const next = tokensOf(rotated);
        expect(next.refresh).not.toBe(tokens.refresh);
        await me(next.access).expect(HttpStatus.OK);
    });

    it('Q-AZ-04: replaying a rotated refresh token revokes every session', async () => {
        const first = tokensOf(await login().expect(HttpStatus.OK));
        const other = tokensOf(await login().expect(HttpStatus.OK));
        const second = tokensOf(
            await refresh(first.refresh).expect(HttpStatus.OK),
        );

        const replay = await refresh(first.refresh).expect(
            HttpStatus.UNAUTHORIZED,
        );
        expect(replay.body).toMatchObject({
            error: { code: ErrorCode.SESSION_EXPIRED },
        });
        await refresh(second.refresh).expect(HttpStatus.UNAUTHORIZED);
        await refresh(other.refresh).expect(HttpStatus.UNAUTHORIZED);
    });

    it('Q-AZ-05: logout revokes the refresh token and clears both cookies', async () => {
        const tokens = tokensOf(await login().expect(HttpStatus.OK));

        const res = await request(ctx.httpServer)
            .post(`${AUTH}/logout`)
            .set('Origin', ORIGIN)
            .set('Cookie', `${REFRESH_COOKIE}=${tokens.refresh}`)
            .expect(HttpStatus.NO_CONTENT);
        const cleared = setCookies(res);
        for (const name of [ACCESS_COOKIE, REFRESH_COOKIE]) {
            expect(cleared[name].value).toBe('');
            expect(cleared[name].line).toMatch(/Expires=Thu, 01 Jan 1970/);
        }

        await refresh(tokens.refresh).expect(HttpStatus.UNAUTHORIZED);
        // Logout succeeds without any session too (E-13).
        await request(ctx.httpServer)
            .post(`${AUTH}/logout`)
            .set('Origin', ORIGIN)
            .expect(HttpStatus.NO_CONTENT);
    });

    it('Q-AZ-06: a disabled admin can neither log in nor refresh', async () => {
        await login('former@example.com').expect(HttpStatus.UNAUTHORIZED);

        const tokens = tokensOf(await login().expect(HttpStatus.OK));
        await ctx.adminRepo!.update({
            where: { id: adminId },
            data: { status: AdminStatus.disabled },
        });
        try {
            await refresh(tokens.refresh).expect(HttpStatus.UNAUTHORIZED);
        } finally {
            await ctx.adminRepo!.update({
                where: { id: adminId },
                data: { status: AdminStatus.active },
            });
        }
    });

    it('Q-AZ-08: admin writes without an allowed Origin are FORBIDDEN', async () => {
        const foreign = await request(ctx.httpServer)
            .post(`${AUTH}/login`)
            .set('Origin', 'https://evil.example')
            .send({ email: 'admin@example.com', password: SECRET })
            .expect(HttpStatus.FORBIDDEN);
        expect(setCookies(foreign)).toEqual({});

        await request(ctx.httpServer)
            .post(`${AUTH}/logout`)
            .expect(HttpStatus.FORBIDDEN);
    });

    it('Q-AZ-09: the Bearer header is ignored while BEARER_AUTH_ENABLED is off', async () => {
        await request(ctx.httpServer)
            .get(`${AUTH}/me`)
            .set('Authorization', `Bearer ${validAccess}`)
            .expect(HttpStatus.UNAUTHORIZED);
    });
});
