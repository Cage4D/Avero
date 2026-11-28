import { execFileSync } from 'node:child_process';
import { HttpStatus } from '@nestjs/common';
import request from 'supertest';
import {
    PostgreSqlContainer,
    type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import {
    RedisContainer,
    type StartedRedisContainer,
} from '@testcontainers/redis';
import { AdminRole, AdminStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../src/common/database/prisma.service.js';
import { PasswordUtil } from '../../src/lib/password.js';
import { AUTH_THROTTLE_LIMIT } from '../../src/common/enums/cache.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import { API_PREFIX } from '../../src/openapi.js';

interface Envelope<T> {
    data: T;
}

interface AuthData {
    user: { id: string; email: string; role: AdminRole };
    accessToken: string;
}

const SECRET = 'correct-horse-battery';

describe('Admin login and /users/me against Postgres + Redis (integration)', () => {
    let pgContainer: StartedPostgreSqlContainer;
    let redisContainer: StartedRedisContainer;
    let ctx: TestAppContext;

    beforeAll(async () => {
        [pgContainer, redisContainer] = await Promise.all([
            new PostgreSqlContainer('postgres:17-alpine').start(),
            new RedisContainer('redis:7-alpine').start(),
        ]);

        const databaseUrl = pgContainer.getConnectionUri();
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
            },
        });

        const prisma = ctx.app.get(PrismaService);
        const passwordHash = await PasswordUtil.hash(SECRET);
        await prisma.adminUser.createMany({
            data: [
                { email: 'grace@example.com', name: 'Grace', passwordHash },
                {
                    email: 'former@example.com',
                    name: 'Former',
                    passwordHash,
                    status: AdminStatus.disabled,
                },
            ],
        });
    });

    afterAll(async () => {
        await ctx?.close();
        await Promise.all([pgContainer?.stop(), redisContainer?.stop()]);
    });

    const login = (email: string, password: string) =>
        request(ctx.httpServer)
            .post(`/${API_PREFIX}/auth/login`)
            .send({ email, password });

    it('reports both Postgres and Redis healthy on readiness', async () => {
        await expect(ctx.readiness.check()).resolves.toEqual({
            ok: true,
            checks: { postgres: 'ok', redis: 'ok' },
        });
    });

    it('logs in against real Postgres and resolves /users/me from the JWT', async () => {
        const res = await login('Grace@Example.com', SECRET).expect(
            HttpStatus.OK,
        );
        const { user, accessToken } = (res.body as Envelope<AuthData>).data;
        expect(user).toMatchObject({
            email: 'grace@example.com',
            role: AdminRole.admin,
        });

        const me = await request(ctx.httpServer)
            .get(`/${API_PREFIX}/users/me`)
            .set('Authorization', `Bearer ${accessToken}`)
            .expect(HttpStatus.OK);
        expect((me.body as Envelope<{ id: string }>).data.id).toBe(user.id);
    });

    it('rejects a wrong password and a disabled admin as INVALID_CREDENTIALS', async () => {
        for (const [email, password] of [
            ['grace@example.com', 'wrong-password'],
            ['former@example.com', SECRET],
        ]) {
            const res = await login(email, password).expect(
                HttpStatus.UNAUTHORIZED,
            );
            expect(res.body).toMatchObject({
                error: { code: ErrorCode.INVALID_CREDENTIALS },
            });
        }
    });

    it('rate-limits login through the Redis throttler store', async () => {
        const statuses: number[] = [];
        for (let i = 0; i <= AUTH_THROTTLE_LIMIT; i++) {
            const res = await login('grace@example.com', 'wrong-password');
            statuses.push(res.status);
        }
        expect(statuses.at(-1)).toBe(HttpStatus.TOO_MANY_REQUESTS);
    });
});
