import { HttpStatus } from '@nestjs/common';
import request from 'supertest';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import {
    CACHE_CONTROL_HEADER,
    NO_STORE,
} from '../../src/common/enums/cache.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import { PrismaService } from '../../src/common/database/prisma.service.js';
import type { ErrorEnvelope } from '../../src/common/errors/app.exception.js';
import type { ValidationResult } from '../../src/lib/rules-engine/index.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import { startSeededPostgres } from './seeded-postgres.js';

const VALIDATE = `/${API_PREFIX}/configurator/validate`;
const LAUNCH = 'gt-launch-edition';
const TOURING = 'gt-touring';
const LAUNCH_BASE_PRICE = 18_950_000;
const TOURING_RULE =
    'Ivory Leather needs the Performance Package on the Touring.';

describe('POST /configurator/validate (E-09) against seeded Postgres (integration)', () => {
    let pgContainer: StartedPostgreSqlContainer;
    let ctx: TestAppContext;
    let prisma: PrismaService;

    beforeAll(async () => {
        let databaseUrl: string;
        ({ container: pgContainer, databaseUrl } = await startSeededPostgres());
        ctx = await bootTestApp({
            inMemory: false,
            env: { DATABASE_URL: databaseUrl },
        });
        prisma = ctx.app.get(PrismaService);
    });

    afterAll(async () => {
        await ctx?.close();
        await pgContainer?.stop();
    });

    const validate = (trim: string, selected: string[]) =>
        request(ctx.httpServer).post(VALIDATE).send({ trim, selected });
    const resultOf = (res: request.Response) =>
        (res.body as { data: ValidationResult }).data;
    const errorOf = (res: request.Response) =>
        (res.body as ErrorEnvelope).error;
    const requiresOn = (result: ValidationResult) =>
        result.conflicts.filter((c) => c.type === 'requires');

    it('accepts a valid selection with its includes and price', async () => {
        const res = await validate(LAUNCH, [
            'paint-titanium-silver',
            'wheel-21-carbon',
            'pkg-performance',
        ]).expect(HttpStatus.OK);
        const result = resultOf(res);
        const latest = await prisma.catalogueRevision.aggregate({
            _max: { version: true },
        });

        expect(result).toMatchObject({
            trim: LAUNCH,
            valid: true,
            conflicts: [],
            rulesVersion: latest._max.version,
            price: { base: LAUNCH_BASE_PRICE, currency: 'EUR' },
        });
        expect(result.included).toContain('brakes-carbon-ceramic');
        expect(result.price.total).toBe(
            result.price.base + result.price.options,
        );
        expect(res.headers[CACHE_CONTROL_HEADER.toLowerCase()]).toBe(NO_STORE);
        expect(res.headers['x-ratelimit-limit']).toBeDefined();
    });

    it('returns the worked example as a requires conflict with a fix, status 200', async () => {
        const res = await validate(LAUNCH, ['wheel-21-carbon']).expect(
            HttpStatus.OK,
        );
        const result = resultOf(res);

        expect(result.valid).toBe(false);
        expect(requiresOn(result)).toEqual([
            expect.objectContaining({
                option: 'wheel-21-carbon',
                needs: 'pkg-performance',
                message:
                    'The 21" Carbon wheels require the Performance Package.',
                fix: { add: ['pkg-performance'], remove: [] },
            }),
        ]);
        expect(requiresOn(result)[0].fixPrice).toBeGreaterThan(0);
    });

    it('applies a rule scoped to one trim only on that trim (Q-RE-18)', async () => {
        const [leather, performance, touring] = await Promise.all([
            prisma.option.findUniqueOrThrow({
                where: { code: 'trim-ivory-leather' },
            }),
            prisma.option.findUniqueOrThrow({
                where: { code: 'pkg-performance' },
            }),
            prisma.trim.findUniqueOrThrow({ where: { code: TOURING } }),
        ]);
        await prisma.optionRule.create({
            data: {
                type: 'requires',
                optionId: leather.id,
                targetOptionId: performance.id,
                trimId: touring.id,
                message: TOURING_RULE,
            },
        });

        const onTouring = resultOf(
            await validate(TOURING, ['trim-ivory-leather']).expect(
                HttpStatus.OK,
            ),
        );
        expect(requiresOn(onTouring)).toEqual([
            expect.objectContaining({
                option: 'trim-ivory-leather',
                needs: 'pkg-performance',
                message: TOURING_RULE,
            }),
        ]);

        const onLaunch = resultOf(
            await validate(LAUNCH, ['trim-ivory-leather']).expect(
                HttpStatus.OK,
            ),
        );
        expect(requiresOn(onLaunch)).toEqual([]);
    });

    it('answers 422 OPTION_NOT_AVAILABLE for a code the trim no longer offers (Q-RE-19)', async () => {
        await prisma.trimOption.deleteMany({
            where: {
                trim: { code: TOURING },
                option: { code: 'trim-ivory-leather' },
            },
        });

        const res = await validate(TOURING, [
            'paint-titanium-silver',
            'trim-ivory-leather',
            'no-such-option',
        ]).expect(HttpStatus.UNPROCESSABLE_ENTITY);
        expect(errorOf(res)).toMatchObject({
            code: ErrorCode.OPTION_NOT_AVAILABLE,
            details: { codes: ['trim-ivory-leather', 'no-such-option'] },
        });

        // Still offered on the other trim.
        await validate(LAUNCH, ['trim-ivory-leather']).expect(HttpStatus.OK);
    });

    it('answers 409 MODEL_NOT_CONFIGURABLE for a trim under a teaser (Q-RE-20)', async () => {
        await prisma.trim.create({
            data: {
                code: 'rs-prototype',
                model: { connect: { code: 'rs' } },
                name: 'Prototype',
                basePrice: 1,
                specs: {},
            },
        });

        const res = await validate('rs-prototype', []).expect(
            HttpStatus.CONFLICT,
        );
        expect(errorOf(res).code).toBe(ErrorCode.MODEL_NOT_CONFIGURABLE);
    });

    it('answers 404 TRIM_NOT_FOUND for an unknown trim', async () => {
        const res = await validate('gt-nope', []).expect(HttpStatus.NOT_FOUND);
        expect(errorOf(res).code).toBe(ErrorCode.TRIM_NOT_FOUND);
    });
});
