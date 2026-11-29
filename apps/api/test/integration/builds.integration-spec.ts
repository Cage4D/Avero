import { HttpStatus } from '@nestjs/common';
import request, { type Response } from 'supertest';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import {
    RedisContainer,
    type StartedRedisContainer,
} from '@testcontainers/redis';
import { PrismaService } from '../../src/common/database/prisma.service.js';
import { BuildRepo } from '../../src/common/repos/build.repo.js';
import { RepoError } from '../../src/common/errors/repo.error.js';
import type { ErrorEnvelope } from '../../src/common/errors/app.exception.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import {
    RECORD_NOT_FOUND,
    UNIQUE_VIOLATION,
} from '../../src/common/enums/prisma.js';
import {
    AVERO_CODE_PATTERN,
    BUILDS_ROUTE,
} from '../../src/common/enums/builds.js';
import { CACHE_CLASSES, NO_STORE } from '../../src/common/enums/cache.js';
import {
    RATE_LIMIT_POLICIES,
    RateLimitPolicy,
} from '../../src/common/enums/rate-limits.js';
import type { BuildResponseDto } from '../../src/modules/core/builds/dto/index.js';
import type { ValidationResult } from '../../src/lib/rules-engine/index.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import { startSeededPostgres } from './seeded-postgres.js';

const BUILDS = `/${API_PREFIX}/${BUILDS_ROUTE}`;
const VALIDATE = `/${API_PREFIX}/configurator/validate`;
const LAUNCH = 'gt-launch-edition';
const VALID = ['paint-titanium-silver', 'wheel-21-carbon', 'pkg-performance'];
const SAVE_LIMIT = RATE_LIMIT_POLICIES[RateLimitPolicy.BUILD_SAVE].limit;
const READ_LIMIT = RATE_LIMIT_POLICIES[RateLimitPolicy.BUILD_READ].limit;

type Saved = BuildResponseDto & { createdAt: string };
const dataOf = <T>(res: Response) => (res.body as { data: T }).data;
const errorOf = (res: Response) => (res.body as ErrorEnvelope).error;

/** Each case gets its own client IP, so rate-limit budgets never overlap. */
let nextIp = 0;
const freshIp = () => `198.51.100.${++nextIp}`;

describe('Builds (S-07, E-10, E-05) against Postgres + Redis (integration)', () => {
    let pgContainer: StartedPostgreSqlContainer;
    let redisContainer: StartedRedisContainer;
    let ctx: TestAppContext;
    let prisma: PrismaService;

    const save = (body: object, ip = freshIp()) =>
        request(ctx.httpServer).post(BUILDS).set('X-Real-IP', ip).send(body);
    const restore = (code: string, ip = freshIp()) =>
        request(ctx.httpServer).get(`${BUILDS}/${code}`).set('X-Real-IP', ip);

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
    });

    afterAll(async () => {
        await ctx?.close();
        await Promise.all([pgContainer?.stop(), redisContainer?.stop()]);
    });

    it('saves a valid build (201) and restores the identical body (200)', async () => {
        const created = await save({ trim: LAUNCH, selected: VALID }).expect(
            HttpStatus.CREATED,
        );
        const saved = dataOf<Saved>(created);
        expect(saved.code).toMatch(AVERO_CODE_PATTERN);
        expect(saved).toMatchObject({
            model: 'gt',
            trim: LAUNCH,
            outdated: false,
            price: { currency: 'EUR' },
        });
        expect(saved.included).toContain('brakes-carbon-ceramic');
        expect(created.headers['cache-control']).toBe(NO_STORE);

        const restored = await restore(saved.code).expect(HttpStatus.OK);
        expect(dataOf<Saved>(restored)).toEqual(saved);
        expect(restored.headers['cache-control']).toBe(CACHE_CLASSES.build);
        expect(restored.headers.etag).toBeUndefined();

        const lower = saved.code.slice(3).toLowerCase();
        const relaxed = await restore(lower).expect(HttpStatus.OK);
        expect(dataOf<Saved>(relaxed).code).toBe(saved.code);
    });

    it('Q-RE-21: an invalid selection is 422 with exactly the E-09 conflicts, and saves nothing', async () => {
        const body = { trim: LAUNCH, selected: ['wheel-21-carbon'] };
        const before = await prisma.build.count();
        const validated = await request(ctx.httpServer)
            .post(VALIDATE)
            .send(body)
            .expect(HttpStatus.OK);

        const res = await save(body).expect(HttpStatus.UNPROCESSABLE_ENTITY);

        expect(errorOf(res).code).toBe(ErrorCode.CONFIGURATION_INVALID);
        expect(errorOf(res).details).toEqual({
            conflicts: dataOf<ValidationResult>(validated).conflicts,
        });
        await expect(prisma.build.count()).resolves.toBe(before);
    });

    it('Q-RE-20: a trim under a teaser model is 409 MODEL_NOT_CONFIGURABLE, and saves nothing', async () => {
        const teaser = await prisma.model.findUniqueOrThrow({
            where: { code: 'rs' },
            select: { id: true, status: true },
        });
        expect(teaser.status).toBe('teaser');
        await prisma.trim.create({
            data: {
                code: 'rs-preview',
                modelId: teaser.id,
                name: 'RS preview',
                basePrice: 30_000_000,
                // S-03 refuses the teaser before reading any trim data.
                specs: {},
            },
        });
        const before = await prisma.build.count();

        const res = await save({ trim: 'rs-preview', selected: [] }).expect(
            HttpStatus.CONFLICT,
        );

        expect(errorOf(res).code).toBe(ErrorCode.MODEL_NOT_CONFIGURABLE);
        await expect(prisma.build.count()).resolves.toBe(before);
    });

    it('Q-ER-07: malformed and unknown codes give identical 404 bodies', async () => {
        const bodies = await Promise.all(
            ['xyz', 'AV-0000OOOO', 'AV-7KQ2M9XDD', 'AV-22222222'].map(
                async (code) => {
                    const res = await restore(code).expect(
                        HttpStatus.NOT_FOUND,
                    );
                    expect(res.headers['cache-control']).toBe(NO_STORE);
                    return res.body as unknown;
                },
            ),
        );
        for (const body of bodies) expect(body).toEqual(bodies[0]);
        expect(bodies[0]).toEqual({
            error: {
                code: ErrorCode.BUILD_NOT_FOUND,
                message: 'Build not found',
            },
        });
    });

    it('Q-RL-06: a duplicate code surfaces as the unique violation the retry loop handles', async () => {
        const repo = ctx.app.get(BuildRepo);
        const { code } = await prisma.build.findFirstOrThrow({
            select: { code: true },
        });
        const insert = (trimCode: string, buildCode: string) =>
            repo
                .create({
                    data: {
                        code: buildCode,
                        trim: { connect: { code: trimCode } },
                        trimCode,
                        selectedOptionCodes: [],
                        includedOptionCodes: [],
                        basePrice: 1,
                        optionsPrice: 0,
                        totalPrice: 1,
                        rulesVersion: 0,
                    },
                })
                .then(
                    () => undefined,
                    (e: unknown) => e,
                );

        const duplicate = await insert(LAUNCH, code);
        expect(
            duplicate instanceof RepoError &&
                duplicate.hasPrismaCode(UNIQUE_VIOLATION),
        ).toBe(true);

        // The service maps this one to TRIM_NOT_FOUND.
        const missingTrim = await insert('no-such-trim', 'AV-23456789');
        expect(
            missingTrim instanceof RepoError &&
                missingTrim.hasPrismaCode(RECORD_NOT_FOUND),
        ).toBe(true);
    });

    it('Q-DI-02: every stored total is base + options, and the database rejects one that is not', async () => {
        const rows = await prisma.build.findMany({
            select: { basePrice: true, optionsPrice: true, totalPrice: true },
        });
        expect(rows.length).toBeGreaterThan(0);
        for (const r of rows) {
            expect(r.totalPrice).toBe(r.basePrice + r.optionsPrice);
        }

        const trim = await prisma.trim.findUniqueOrThrow({
            where: { code: LAUNCH },
            select: { id: true },
        });
        const bad = (
            code: string,
            prices: {
                basePrice: number;
                optionsPrice: number;
                totalPrice: number;
            },
        ) =>
            prisma.build.create({
                data: {
                    code,
                    trimId: trim.id,
                    trimCode: LAUNCH,
                    selectedOptionCodes: [],
                    includedOptionCodes: [],
                    rulesVersion: 0,
                    ...prices,
                },
            });
        await expect(
            bad('AV-XXXXXXX2', {
                basePrice: 10,
                optionsPrice: 5,
                totalPrice: 1,
            }),
        ).rejects.toThrow(/Build_totalPrice_check/);
        await expect(
            bad('AV-XXXXXXX3', {
                basePrice: -10,
                optionsPrice: 5,
                totalPrice: -5,
            }),
        ).rejects.toThrow(/Build_prices_nonnegative_check/);
    });

    it(`Q-SE-04: E-10 allows ${SAVE_LIMIT} saves per IP per hour, then 429`, async () => {
        const ip = freshIp();
        for (let i = 0; i < SAVE_LIMIT; i++) {
            // An invalid body still spends budget: the guard runs first.
            await save({}, ip).expect(HttpStatus.BAD_REQUEST);
        }
        const blocked = await save({}, ip).expect(HttpStatus.TOO_MANY_REQUESTS);
        expect(errorOf(blocked).code).toBe(ErrorCode.RATE_LIMITED);
        expect(blocked.headers['retry-after']).toBeDefined();
        await save({}).expect(HttpStatus.BAD_REQUEST);
    });

    it(`Q-SE-04: E-05 allows ${READ_LIMIT} reads per IP per minute, then 429`, async () => {
        const ip = freshIp();
        for (let i = 0; i < READ_LIMIT; i++) {
            await restore('xyz', ip).expect(HttpStatus.NOT_FOUND);
        }
        const blocked = await restore('xyz', ip).expect(
            HttpStatus.TOO_MANY_REQUESTS,
        );
        expect(errorOf(blocked).code).toBe(ErrorCode.RATE_LIMITED);
    });

    // Last: it changes a catalogue price and bumps the rules version.
    it('Q-RE-22: after a price change and a revision bump, restore keeps the saved price and is outdated', async () => {
        const saved = dataOf<Saved>(
            await save({ trim: LAUNCH, selected: VALID }).expect(
                HttpStatus.CREATED,
            ),
        );
        await prisma.trimOption.updateMany({
            where: {
                trim: { code: LAUNCH },
                option: { code: 'paint-titanium-silver' },
            },
            data: { price: { increment: 100_000 } },
        });
        await prisma.catalogueRevision.create({
            data: {
                version: saved.rulesVersion + 1,
                summary: 'Q-RE-22 price change',
            },
        });

        const restored = dataOf<Saved>(
            await restore(saved.code).expect(HttpStatus.OK),
        );
        expect(restored.price).toEqual(saved.price);
        expect(restored.rulesVersion).toBe(saved.rulesVersion);
        expect(restored.outdated).toBe(true);

        const fresh = dataOf<Saved>(
            await save({ trim: LAUNCH, selected: VALID }).expect(
                HttpStatus.CREATED,
            ),
        );
        expect(fresh.price.options).toBe(saved.price.options + 100_000);
        expect(fresh).toMatchObject({
            rulesVersion: saved.rulesVersion + 1,
            outdated: false,
        });
    });
});
