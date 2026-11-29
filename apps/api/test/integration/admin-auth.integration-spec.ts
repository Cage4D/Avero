import { execFileSync } from 'node:child_process';
import { HttpStatus } from '@nestjs/common';
import request, { type Response } from 'supertest';
import {
    PostgreSqlContainer,
    type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import {
    RedisContainer,
    type StartedRedisContainer,
} from '@testcontainers/redis';
import { AdminStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../src/common/database/prisma.service.js';
import { PasswordUtil } from '../../src/lib/password.js';
import { hashRefreshToken } from '../../src/lib/session-token.js';
import {
    RATE_LIMIT_POLICIES,
    RateLimitPolicy,
} from '../../src/common/enums/rate-limits.js';

const LOGIN_LIMIT = RATE_LIMIT_POLICIES[RateLimitPolicy.ADMIN_LOGIN].limit;
import {
    ACCESS_COOKIE,
    ADMIN_AUTH_ROUTE,
    REFRESH_COOKIE,
} from '../../src/common/enums/auth.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import { AdminAuthService } from '../../src/modules/core/admin-auth/admin-auth.service.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import { API_PREFIX } from '../../src/openapi.js';

const SECRET = 'correct-horse-battery';
const ORIGIN = 'http://localhost:3000';
const AUTH = `/${API_PREFIX}/${ADMIN_AUTH_ROUTE}`;

const cookieValue = (res: Response, name: string): string => {
    const raw = res.headers['set-cookie'] as unknown as string[];
    const line = raw.find((l) => l.startsWith(`${name}=`)) ?? '';
    return line.slice(name.length + 1).split(';')[0];
};

const median = (values: number[]): number => {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = sorted.length / 2;
    return sorted.length % 2
        ? sorted[Math.floor(mid)]
        : (sorted[mid - 1] + sorted[mid]) / 2;
};

describe('Admin auth against Postgres + Redis (integration)', () => {
    let pgContainer: StartedPostgreSqlContainer;
    let redisContainer: StartedRedisContainer;
    let ctx: TestAppContext;
    let prisma: PrismaService;
    let databaseUrl: string;
    let graceId: string;

    const login = (app: TestAppContext, email: string, password = SECRET) =>
        request(app.httpServer)
            .post(`${AUTH}/login`)
            .set('Origin', ORIGIN)
            .send({ email, password });

    const refresh = (token: string) =>
        request(ctx.httpServer)
            .post(`${AUTH}/refresh`)
            .set('Origin', ORIGIN)
            .set('Cookie', `${REFRESH_COOKIE}=${token}`);

    beforeAll(async () => {
        [pgContainer, redisContainer] = await Promise.all([
            new PostgreSqlContainer('postgres:17-alpine').start(),
            new RedisContainer('redis:7-alpine').start(),
        ]);
        databaseUrl = pgContainer.getConnectionUri();
        execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
            env: {
                ...process.env,
                DATABASE_URL: databaseUrl,
                DIRECT_URL: databaseUrl,
            },
            stdio: 'pipe',
            shell: process.platform === 'win32',
        });

        ctx = await bootTestApp({
            inMemory: false,
            env: {
                DATABASE_URL: databaseUrl,
                REDIS_URL: redisContainer.getConnectionUrl(),
                // Lets the per-email case present distinct client IPs.
                TRUSTED_IP_HEADER: 'x-real-ip',
            },
        });
        prisma = ctx.app.get(PrismaService);
        const passwordHash = await PasswordUtil.hash(SECRET);
        const grace = await prisma.adminUser.create({
            data: { email: 'grace@example.com', name: 'Grace', passwordHash },
        });
        graceId = grace.id;
        await prisma.adminUser.create({
            data: {
                email: 'former@example.com',
                name: 'Former',
                passwordHash,
                status: AdminStatus.disabled,
            },
        });
    });

    afterAll(async () => {
        await ctx?.close();
        await Promise.all([pgContainer?.stop(), redisContainer?.stop()]);
    });

    it('reports both Postgres and Redis healthy on readiness', async () => {
        await expect(ctx.readiness.check()).resolves.toEqual({
            ok: true,
            checks: { postgres: 'ok', redis: 'ok' },
        });
    });

    it('logs in: stores only the token hash, records lastLoginAt, and me works', async () => {
        const res = await login(ctx, 'Grace@Example.com').expect(HttpStatus.OK);
        const refreshToken = cookieValue(res, REFRESH_COOKIE);

        const session = await prisma.adminSession.findUniqueOrThrow({
            where: { refreshTokenHash: hashRefreshToken(refreshToken) },
        });
        expect(session).toMatchObject({ adminId: graceId, revokedAt: null });
        expect(JSON.stringify(session)).not.toContain(refreshToken);
        const grace = await prisma.adminUser.findUniqueOrThrow({
            where: { id: graceId },
        });
        expect(grace.lastLoginAt).toBeInstanceOf(Date);

        await request(ctx.httpServer)
            .get(`${AUTH}/me`)
            .set(
                'Cookie',
                `${ACCESS_COOKIE}=${cookieValue(res, ACCESS_COOKIE)}`,
            )
            .expect(HttpStatus.OK);
    });

    it('Q-AZ-04: refresh-token reuse revokes every session in one transaction', async () => {
        const a = cookieValue(
            await login(ctx, 'grace@example.com').expect(HttpStatus.OK),
            REFRESH_COOKIE,
        );
        const b = cookieValue(
            await login(ctx, 'grace@example.com').expect(HttpStatus.OK),
            REFRESH_COOKIE,
        );
        const rotated = await refresh(a).expect(HttpStatus.OK);
        const rotatedSession = await prisma.adminSession.findUniqueOrThrow({
            where: {
                refreshTokenHash: hashRefreshToken(
                    cookieValue(rotated, REFRESH_COOKIE),
                ),
            },
        });
        expect(rotatedSession.previousTokenHash).toBe(hashRefreshToken(a));

        const replay = await refresh(a).expect(HttpStatus.UNAUTHORIZED);
        expect(replay.body).toMatchObject({
            error: { code: ErrorCode.SESSION_EXPIRED },
        });
        await expect(
            prisma.adminSession.count({
                where: { adminId: graceId, revokedAt: null },
            }),
        ).resolves.toBe(0);
        await refresh(b).expect(HttpStatus.UNAUTHORIZED);
    });

    it('Q-AZ-05: logout revokes the session row', async () => {
        const token = cookieValue(
            await login(ctx, 'grace@example.com').expect(HttpStatus.OK),
            REFRESH_COOKIE,
        );
        await request(ctx.httpServer)
            .post(`${AUTH}/logout`)
            .set('Origin', ORIGIN)
            .set('Cookie', `${REFRESH_COOKIE}=${token}`)
            .expect(HttpStatus.NO_CONTENT);

        const session = await prisma.adminSession.findUniqueOrThrow({
            where: { refreshTokenHash: hashRefreshToken(token) },
        });
        expect(session.revokedAt).toBeInstanceOf(Date);
        await refresh(token).expect(HttpStatus.UNAUTHORIZED);
    });

    it('Q-AZ-06: a disabled admin can neither log in nor refresh', async () => {
        const failed = await login(ctx, 'former@example.com').expect(
            HttpStatus.UNAUTHORIZED,
        );
        expect(failed.body).toMatchObject({
            error: { code: ErrorCode.INVALID_CREDENTIALS },
        });

        const token = cookieValue(
            await login(ctx, 'grace@example.com').expect(HttpStatus.OK),
            REFRESH_COOKIE,
        );
        await prisma.adminUser.update({
            where: { id: graceId },
            data: { status: AdminStatus.disabled },
        });
        try {
            await refresh(token).expect(HttpStatus.UNAUTHORIZED);
        } finally {
            await prisma.adminUser.update({
                where: { id: graceId },
                data: { status: AdminStatus.active },
            });
        }
    });

    it('rate-limits login per IP (ADMIN_LOGIN) through the Redis store', async () => {
        const statuses: number[] = [];
        for (let i = 0; i <= LOGIN_LIMIT; i++) {
            const res = await login(ctx, 'grace@example.com', 'wrong-password');
            statuses.push(res.status);
        }
        expect(statuses.at(-1)).toBe(HttpStatus.TOO_MANY_REQUESTS);
        const blocked = await login(ctx, 'grace@example.com');
        expect(blocked.body).toMatchObject({
            error: { code: ErrorCode.RATE_LIMITED },
        });
        expect(blocked.headers['retry-after']).toBeDefined();
    });

    it('rate-limits login per email (ADMIN_LOGIN) across different IPs', async () => {
        const attempt = (i: number) =>
            request(ctx.httpServer)
                .post(`${AUTH}/login`)
                .set('Origin', ORIGIN)
                .set('X-Real-IP', `198.51.100.${i + 1}`)
                .send({
                    email: 'Target@Example.com',
                    password: 'wrong-password',
                });

        for (let i = 0; i < LOGIN_LIMIT; i++) {
            await attempt(i).expect(HttpStatus.UNAUTHORIZED);
        }
        const blocked = await attempt(LOGIN_LIMIT).expect(
            HttpStatus.TOO_MANY_REQUESTS,
        );
        expect(blocked.body).toMatchObject({
            error: { code: ErrorCode.RATE_LIMITED },
        });
    });

    it('Q-SE-02: unknown email and wrong password take similar time (± 20%)', async () => {
        // Service level: the HTTP throttle would cap the sample count, and
        // the database lookup plus bcrypt are what could leak timing.
        const auth = ctx.app.get(AdminAuthService);
        const time = async (email: string) => {
            const start = process.hrtime.bigint();
            await expect(
                auth.login({ email, password: 'wrong-password' }, {}),
            ).rejects.toMatchObject({ code: ErrorCode.INVALID_CREDENTIALS });
            return Number(process.hrtime.bigint() - start);
        };
        // Warm up, then interleave so machine load hits both sides alike.
        await time('nobody@example.com');
        await time('grace@example.com');
        const unknown: number[] = [];
        const wrong: number[] = [];
        for (let i = 0; i < 8; i++) {
            unknown.push(await time('nobody@example.com'));
            wrong.push(await time('grace@example.com'));
        }
        const ratio = median(unknown) / median(wrong);
        expect(ratio).toBeGreaterThan(0.8);
        expect(ratio).toBeLessThan(1.2);
    });
});
