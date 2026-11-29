import { HttpStatus } from '@nestjs/common';
import request, { type Response } from 'supertest';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import {
    RedisContainer,
    type StartedRedisContainer,
} from '@testcontainers/redis';
import { PrismaService } from '../../src/common/database/prisma.service.js';
import { PasswordUtil } from '../../src/lib/password.js';
import type { ErrorEnvelope } from '../../src/common/errors/app.exception.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import {
    ACCESS_COOKIE,
    ADMIN_AUTH_ROUTE,
} from '../../src/common/enums/auth.js';
import { BUILDS_ROUTE } from '../../src/common/enums/builds.js';
import {
    ADMIN_ENQUIRIES_ROUTE,
    ENQUIRIES_ROUTE,
} from '../../src/common/enums/enquiries.js';
import {
    RATE_LIMIT_POLICIES,
    RateLimitPolicy,
} from '../../src/common/enums/rate-limits.js';
import type {
    EnquiryDetailDto,
    EnquiryPageDto,
    EnquiryReceiptDto,
} from '../../src/modules/core/enquiries/dto/index.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import { startSeededPostgres } from './seeded-postgres.js';

const ENQUIRIES = `/${API_PREFIX}/${ENQUIRIES_ROUTE}`;
const ADMIN = `/${API_PREFIX}/${ADMIN_ENQUIRIES_ROUTE}`;
const ORIGIN = 'http://localhost:3000';
const SECRET = 'correct-horse-battery';
const LIMIT = RATE_LIMIT_POLICIES[RateLimitPolicy.ENQUIRY].limit;
const UA = 'EnquiryProbe/9.9 (privacy-check)';

const dataOf = <T>(res: Response) => (res.body as { data: T }).data;
const errorOf = (res: Response) => (res.body as ErrorEnvelope).error;
const utcDate = (days: number, years = 0) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + days);
    d.setUTCFullYear(d.getUTCFullYear() + years);
    return d.toISOString().slice(0, 10);
};

const BASE = {
    type: 'general',
    name: 'Ana Silva',
    email: 'Ana@Example.com',
    message: 'Hello from the integration test',
    consent: true,
};

let nextIp = 0;
const freshIp = () => `198.51.100.${++nextIp}`;

describe('Enquiries (E-11, E-16–E-18) against Postgres + Redis (integration)', () => {
    let pgContainer: StartedPostgreSqlContainer;
    let redisContainer: StartedRedisContainer;
    let ctx: TestAppContext;
    let prisma: PrismaService;
    let cookie: string;
    let adminId: string;

    const submit = (body: object, ip = freshIp()) =>
        request(ctx.httpServer)
            .post(ENQUIRIES)
            .set('X-Real-IP', ip)
            .set('User-Agent', UA)
            .send(body);
    const created = async (body: object) =>
        dataOf<EnquiryReceiptDto>(
            await submit({ ...BASE, ...body }).expect(HttpStatus.CREATED),
        ).reference;
    const admin = (path = '') =>
        request(ctx.httpServer).get(`${ADMIN}${path}`).set('Cookie', cookie);
    const patch = (id: string, body: object) =>
        request(ctx.httpServer)
            .patch(`${ADMIN}/${id}`)
            .set('Cookie', cookie)
            .set('Origin', ORIGIN)
            .send(body);

    beforeAll(async () => {
        let databaseUrl: string;
        [{ container: pgContainer, databaseUrl }, redisContainer] =
            await Promise.all([
                startSeededPostgres(),
                new RedisContainer('redis:7-alpine').start(),
            ]);
        ctx = await bootTestApp({
            inMemory: false,
            env: {
                DATABASE_URL: databaseUrl,
                REDIS_URL: redisContainer.getConnectionUrl(),
                TRUSTED_IP_HEADER: 'x-real-ip',
            },
        });
        prisma = ctx.app.get(PrismaService);
        const passwordHash = await PasswordUtil.hash(SECRET);
        adminId = (
            await prisma.adminUser.create({
                data: {
                    email: 'lead@example.com',
                    name: 'Lead Admin',
                    passwordHash,
                },
            })
        ).id;
        const login = await request(ctx.httpServer)
            .post(`/${API_PREFIX}/${ADMIN_AUTH_ROUTE}/login`)
            .set('Origin', ORIGIN)
            .send({ email: 'lead@example.com', password: SECRET })
            .expect(HttpStatus.OK);
        const raw = login.headers['set-cookie'] as unknown as string[];
        cookie = (
            raw.find((l) => l.startsWith(`${ACCESS_COOKIE}=`)) ?? ''
        ).split(';')[0];
    });

    afterAll(async () => {
        await ctx?.close();
        await Promise.all([pgContainer?.stop(), redisContainer?.stop()]);
    });

    it('stores a real enquiry: lower-cased email, consentAt, and no IP or user agent (Q-PV-01)', async () => {
        const ip = freshIp();
        const reference = dataOf<EnquiryReceiptDto>(
            await submit(BASE, ip).expect(HttpStatus.CREATED),
        ).reference;
        const row = await prisma.enquiry.findUniqueOrThrow({
            where: { id: reference },
        });
        expect(row).toMatchObject({
            email: 'ana@example.com',
            status: 'new',
            consent: true,
            buildId: null,
        });
        expect(row.consentAt).toBeInstanceOf(Date);
        const stored = JSON.stringify(row);
        expect(stored).not.toContain(ip);
        expect(stored).not.toContain('EnquiryProbe');
    });

    it('the honeypot 201 cannot be told apart from a real one, and stores nothing', async () => {
        const real = await submit(BASE).expect(HttpStatus.CREATED);
        const before = await prisma.enquiry.count();
        const trap = await submit({
            ...BASE,
            website: 'http://spam.example',
        }).expect(HttpStatus.CREATED);

        await expect(prisma.enquiry.count()).resolves.toBe(before);
        const real201 = dataOf<EnquiryReceiptDto>(real);
        const trap201 = dataOf<EnquiryReceiptDto>(trap);
        expect(Object.keys(trap.body as object)).toEqual(
            Object.keys(real.body as object),
        );
        expect({ ...trap201, reference: 'x' }).toEqual({
            ...real201,
            reference: 'x',
        });
        expect(trap201.reference).toMatch(/^c[0-9a-z]{24}$/);
        expect(trap201.reference).toHaveLength(real201.reference.length);
        expect(Object.keys(trap.headers).sort()).toEqual(
            Object.keys(real.headers).sort(),
        );
        expect(trap.headers['content-length']).toBe(
            real.headers['content-length'],
        );
    });

    it.each([
        ['tomorrow', 1, 0],
        ['exactly one year ahead', 0, 1],
    ])('Q-IV-06: accepts a test drive %s', async (_, days, years) => {
        const date = utcDate(days, years);
        const reference = await created({
            type: 'test_drive',
            preferredDate: date,
            showroom: 'munich_gallery',
        });
        const row = await prisma.enquiry.findUniqueOrThrow({
            where: { id: reference },
        });
        expect(row.preferredDate?.toISOString().slice(0, 10)).toBe(date);
        expect(row.showroom).toBe('munich_gallery');
    });

    it('links a build by a relaxed code; an unknown code is BUILD_NOT_FOUND', async () => {
        const build = dataOf<{ code: string }>(
            await request(ctx.httpServer)
                .post(`/${API_PREFIX}/${BUILDS_ROUTE}`)
                .set('X-Real-IP', freshIp())
                .send({
                    trim: 'gt-launch-edition',
                    selected: [
                        'paint-titanium-silver',
                        'wheel-21-carbon',
                        'pkg-performance',
                    ],
                })
                .expect(HttpStatus.CREATED),
        );
        const reference = await created({
            type: 'vehicle',
            buildCode: build.code.slice(3).toLowerCase(),
        });
        const detail = dataOf<EnquiryDetailDto>(
            await admin(`/${reference}`).expect(HttpStatus.OK),
        );
        expect(detail.buildCode).toBe(build.code);
        expect(detail.build).toMatchObject({
            code: build.code,
            outdated: false,
        });

        const missing = await submit({
            ...BASE,
            buildCode: 'AV-22222222',
        }).expect(HttpStatus.NOT_FOUND);
        expect(errorOf(missing).code).toBe(ErrorCode.BUILD_NOT_FOUND);
    });

    it(`Q-SE-04: E-11 allows ${LIMIT} per IP per hour, then 429`, async () => {
        const ip = freshIp();
        for (let i = 0; i < LIMIT; i++) {
            await submit({}, ip).expect(HttpStatus.BAD_REQUEST);
        }
        const blocked = await submit({}, ip).expect(
            HttpStatus.TOO_MANY_REQUESTS,
        );
        expect(errorOf(blocked).code).toBe(ErrorCode.RATE_LIMITED);
    });

    it('E-16: filters by type, status, hasBuild and date, newest first', async () => {
        const all = dataOf<EnquiryPageDto>(
            await admin('?limit=100').expect(HttpStatus.OK),
        );
        const times = all.items.map((i) => Date.parse(String(i.createdAt)));
        expect(times).toEqual([...times].sort((a, b) => b - a));

        const drives = dataOf<EnquiryPageDto>(
            await admin('?type=test_drive&limit=100'),
        );
        expect(drives.items.length).toBeGreaterThanOrEqual(2);
        expect(drives.items.every((i) => i.type === 'test_drive')).toBe(true);

        const linked = dataOf<EnquiryPageDto>(
            await admin('?hasBuild=true&limit=100'),
        );
        expect(linked.items.length).toBeGreaterThan(0);
        expect(linked.items.every((i) => i.buildCode !== null)).toBe(true);
        const unlinked = dataOf<EnquiryPageDto>(
            await admin('?hasBuild=false&limit=100'),
        );
        expect(unlinked.items.every((i) => i.buildCode === null)).toBe(true);

        const today = utcDate(0);
        const fresh = dataOf<EnquiryPageDto>(
            await admin(`?from=${today}&to=${today}&limit=100`),
        );
        expect(fresh.items.length).toBeGreaterThanOrEqual(5);
        const future = dataOf<EnquiryPageDto>(
            await admin(`?from=${utcDate(1)}`),
        );
        expect(future.items).toEqual([]);

        const fresh0 = dataOf<EnquiryPageDto>(
            await admin('?status=new&limit=100'),
        );
        expect(fresh0.items.every((i) => i.status === 'new')).toBe(true);
    });

    it('E-16: pages with a signed cursor without gaps or repeats; bad input is 400', async () => {
        const all = dataOf<EnquiryPageDto>(await admin('?limit=100')).items.map(
            (i) => i.id,
        );
        const walked: string[] = [];
        let cursor: string | null = null;
        do {
            const query: string = cursor
                ? `?limit=2&cursor=${cursor}`
                : '?limit=2';
            const page: EnquiryPageDto = dataOf<EnquiryPageDto>(
                await admin(query),
            );
            walked.push(...page.items.map((i) => i.id));
            cursor = page.nextCursor;
        } while (cursor);
        expect(walked).toEqual(all);

        for (const bad of [
            '?cursor=forged',
            `?from=${utcDate(2)}&to=${utcDate(1)}`,
            '?hasBuild=yes',
        ]) {
            const res = await admin(bad).expect(HttpStatus.BAD_REQUEST);
            expect(errorOf(res).code).toBe(ErrorCode.VALIDATION_FAILED);
        }
    });

    it('E-18: a test drive walks new → contacted → scheduled → closed with authored notes', async () => {
        const id = await created({
            type: 'test_drive',
            preferredDate: utcDate(7),
        });

        await patch(id, {
            status: 'contacted',
            expectedStatus: 'new',
            note: 'Called.',
        }).expect(HttpStatus.OK);
        await patch(id, { status: 'scheduled' }).expect(HttpStatus.OK);
        const done = dataOf<EnquiryDetailDto>(
            await patch(id, { status: 'closed', note: 'Drove it.' }).expect(
                HttpStatus.OK,
            ),
        );

        expect(done).toMatchObject({ status: 'closed', noteCount: 2 });
        expect(done.notes.map((n) => n.body)).toEqual(['Called.', 'Drove it.']);
        expect(done.notes[0].author).toEqual({
            id: adminId,
            name: 'Lead Admin',
        });

        const reread = dataOf<EnquiryDetailDto>(
            await admin(`/${id}`).expect(HttpStatus.OK),
        );
        expect(reread).toEqual(done);
    });

    it('E-18: scheduled on a general enquiry is 422; a stale expectedStatus is 409; unknown id 404', async () => {
        const id = await created({});
        await patch(id, { status: 'contacted' }).expect(HttpStatus.OK);

        const invalid = await patch(id, { status: 'scheduled' }).expect(
            HttpStatus.UNPROCESSABLE_ENTITY,
        );
        expect(errorOf(invalid).code).toBe(ErrorCode.INVALID_STATUS_TRANSITION);

        const stale = await patch(id, {
            status: 'closed',
            expectedStatus: 'new',
        }).expect(HttpStatus.CONFLICT);
        expect(errorOf(stale).code).toBe(ErrorCode.CONFLICT);

        const missing = await patch('cnosuchenquiry000000000000', {
            note: 'x',
        }).expect(HttpStatus.NOT_FOUND);
        expect(errorOf(missing).code).toBe(ErrorCode.ENQUIRY_NOT_FOUND);

        await patch(id, {}).expect(HttpStatus.BAD_REQUEST);
    });

    it('E-18: two simultaneous changes from new: exactly one wins, the other is 409', async () => {
        const id = await created({});
        const results = await Promise.all([
            patch(id, {
                status: 'contacted',
                expectedStatus: 'new',
                note: 'A',
            }),
            patch(id, { status: 'closed', expectedStatus: 'new', note: 'B' }),
        ]);
        expect(results.map((r) => r.status).sort()).toEqual([
            HttpStatus.OK,
            HttpStatus.CONFLICT,
        ]);
        await expect(
            prisma.enquiryNote.count({ where: { enquiryId: id } }),
        ).resolves.toBe(1);
    });
});
