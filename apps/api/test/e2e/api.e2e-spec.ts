import { HttpStatus } from '@nestjs/common';
import request from 'supertest';
import { AdminRole, AdminStatus } from '../../generated/prisma/enums.js';
import { PasswordUtil } from '../../src/lib/password.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import { API_PREFIX } from '../../src/openapi.js';

interface Envelope<T> {
    statusCode: number;
    message: string;
    data: T;
    timestamp: string;
}

interface AuthData {
    user: { id: string; name: string; email: string; role: AdminRole };
    accessToken: string;
}

interface AdminData {
    id: string;
    name: string;
    email: string;
    role: AdminRole;
    status: AdminStatus;
}

const SECRET = 'correct-horse-battery';

describe('API HTTP pipeline (e2e)', () => {
    let ctx: TestAppContext;
    let adminToken: string;

    beforeAll(async () => {
        ctx = await bootTestApp({ inMemory: true });
        const hash = await PasswordUtil.hash(SECRET);
        ctx.adminRepo?.seed({
            name: 'Grace Hopper',
            email: 'admin@example.com',
            passwordHash: hash,
        });
        ctx.adminRepo?.seed({
            name: 'Former Admin',
            email: 'former@example.com',
            passwordHash: hash,
            status: AdminStatus.disabled,
        });

        const loginRes = await request(ctx.httpServer)
            .post(`/${API_PREFIX}/auth/login`)
            .send({ email: 'admin@example.com', password: SECRET })
            .expect(HttpStatus.OK);
        adminToken = (loginRes.body as Envelope<AuthData>).data.accessToken;
    });

    afterAll(async () => {
        await ctx?.close();
    });

    it('wraps GET /api/health in the standard response envelope', async () => {
        const res = await request(ctx.httpServer)
            .get(`/${API_PREFIX}/health`)
            .expect(HttpStatus.OK);
        const body = res.body as Envelope<{ status: string }>;

        expect(body.statusCode).toBe(HttpStatus.OK);
        expect(body.message).toBe('Success');
        expect(body.data).toMatchObject({ status: 'ok' });
        expect(typeof body.timestamp).toBe('string');
    });

    it('sends security headers on every response', async () => {
        const res = await request(ctx.httpServer)
            .get(`/${API_PREFIX}/health`)
            .expect(HttpStatus.OK);

        expect(res.headers['strict-transport-security']).toBeDefined();
        expect(res.headers['x-content-type-options']).toBe('nosniff');
        expect(res.headers['content-security-policy']).toBeDefined();
        expect(res.headers['x-powered-by']).toBeUndefined();
    });

    it('logs in case-insensitively and returns the admin from /users/me', async () => {
        const login = await request(ctx.httpServer)
            .post(`/${API_PREFIX}/auth/login`)
            .send({ email: 'Admin@Example.com', password: SECRET })
            .expect(HttpStatus.OK);
        const { user } = (login.body as Envelope<AuthData>).data;
        expect(user).toMatchObject({
            name: 'Grace Hopper',
            email: 'admin@example.com',
            role: AdminRole.admin,
        });

        const me = await request(ctx.httpServer)
            .get(`/${API_PREFIX}/users/me`)
            .set('Authorization', `Bearer ${adminToken}`)
            .expect(HttpStatus.OK);
        expect((me.body as Envelope<AdminData>).data).toMatchObject({
            id: user.id,
            email: 'admin@example.com',
            status: AdminStatus.active,
        });
    });

    it.each([
        ['an unknown email', 'nobody@example.com', SECRET],
        ['a wrong password', 'admin@example.com', 'wrong-password'],
        ['a disabled admin', 'former@example.com', SECRET],
    ])('rejects %s with 401', async (_label, email, password) => {
        await request(ctx.httpServer)
            .post(`/${API_PREFIX}/auth/login`)
            .send({ email, password })
            .expect(HttpStatus.UNAUTHORIZED);
    });

    it('rejects a malformed login body with 400', async () => {
        await request(ctx.httpServer)
            .post(`/${API_PREFIX}/auth/login`)
            .send({ email: 'not-an-email', password: '' })
            .expect(HttpStatus.BAD_REQUEST);
    });

    it('requires a valid bearer token on /users/me', async () => {
        await request(ctx.httpServer)
            .get(`/${API_PREFIX}/users/me`)
            .expect(HttpStatus.UNAUTHORIZED);
        await request(ctx.httpServer)
            .get(`/${API_PREFIX}/users/me`)
            .set('Authorization', 'Bearer not-a-jwt')
            .expect(HttpStatus.UNAUTHORIZED);
    });

    it('no longer serves the retired routes', async () => {
        await request(ctx.httpServer)
            .post(`/${API_PREFIX}/auth/register`)
            .send({ name: 'x', email: 'x@example.com', password: SECRET })
            .expect(HttpStatus.NOT_FOUND);
        await request(ctx.httpServer)
            .get(`/${API_PREFIX}/users`)
            .set('Authorization', `Bearer ${adminToken}`)
            .expect(HttpStatus.NOT_FOUND);
        await request(ctx.httpServer)
            .get(`/${API_PREFIX}/stats/users/total?period=month`)
            .set('Authorization', `Bearer ${adminToken}`)
            .expect(HttpStatus.NOT_FOUND);
    });
});
