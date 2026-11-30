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
const API = `/${API_PREFIX}/admin`;
const ID = 'cm5x0k2l40000abcd1234efgh';
const BOOT_TIMEOUT_MS = 30_000;

const SPECS = {
    powerKw: 1,
    torqueNm: 1,
    zeroTo100S: 1,
    topSpeedKmh: 1,
    weightKg: 1,
    extras: {},
};
/** One valid create body per resource, so only the case under test fails. */
const VALID: Record<string, object> = {
    models: { code: 'gt', name: 'GT', status: 'teaser', sortOrder: 0 },
    trims: {
        code: 'gt-x',
        modelCode: 'gt',
        name: 'X',
        basePrice: 1,
        specs: SPECS,
        sortOrder: 0,
    },
    categories: {
        code: 'paint',
        name: 'Paint',
        selection: 'single',
        required: true,
        sortOrder: 0,
    },
    options: {
        code: 'paint-black',
        categoryCode: 'paint',
        name: 'Black',
        isDefault: true,
        sortOrder: 0,
    },
    [`trims/${ID}/options`]: { optionCode: 'paint-black', price: 0 },
    rules: {
        type: 'requires',
        optionCode: 'a',
        targetOptionCode: 'b',
        message: 'm',
    },
};
const RESOURCES = Object.keys(VALID);

const errorOf = (res: Response) => (res.body as ErrorEnvelope).error;
const pathsOf = (res: Response) =>
    (errorOf(res).details as { fields: { path: string }[] }).fields.map(
        (f) => f.path,
    );

/**
 * Database-free: every case is decided by guards or validation before a row is
 * read. Guards, versions and INV-02 run on Postgres in the integration suite.
 */
describe('Catalogue admin request handling (e2e)', () => {
    let ctx: TestAppContext;
    let access: string;

    const post = (
        resource: string,
        body: object,
        origin: string | null = ORIGIN,
    ) => {
        const call = request(ctx.httpServer)
            .post(`${API}/${resource}`)
            .set('Cookie', `${ACCESS_COOKIE}=${access}`);
        return (origin ? call.set('Origin', origin) : call).send(body);
    };

    beforeAll(async () => {
        ctx = await bootTestApp({ inMemory: true });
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

    it.each(RESOURCES)('GET %s without a session is 401', async (resource) => {
        const res = await request(ctx.httpServer).get(`${API}/${resource}`);
        expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
        expect(errorOf(res).code).toBe(ErrorCode.UNAUTHORIZED);
    });

    it.each(RESOURCES)(
        'Q-AZ-08: POST %s from a foreign Origin is 403',
        async (resource) => {
            const res = await post(
                resource,
                VALID[resource],
                'https://evil.example',
            );
            expect(res.status).toBe(HttpStatus.FORBIDDEN);
            expect(errorOf(res).code).toBe(ErrorCode.FORBIDDEN);
        },
    );

    it.each(RESOURCES)(
        'Q-AZ-08: POST %s without an Origin is 403',
        async (resource) => {
            const res = await post(resource, VALID[resource], null);
            expect(res.status).toBe(HttpStatus.FORBIDDEN);
        },
    );

    it.each(['models', 'trims', 'categories', 'options', 'rules'])(
        'PATCH and DELETE %s from a foreign Origin are 403',
        async (resource) => {
            const patch = await request(ctx.httpServer)
                .patch(`${API}/${resource}/${ID}`)
                .set('Cookie', `${ACCESS_COOKIE}=${access}`)
                .set('Origin', 'https://evil.example')
                .send({});
            const del = await request(ctx.httpServer)
                .delete(`${API}/${resource}/${ID}`)
                .set('Cookie', `${ACCESS_COOKIE}=${access}`)
                .set('Origin', 'https://evil.example');
            expect([patch.status, del.status]).toEqual([
                HttpStatus.FORBIDDEN,
                HttpStatus.FORBIDDEN,
            ]);
        },
    );

    it.each([
        ['models', { ...VALID.models, code: 'GT' }, 'code'],
        ['models', { ...VALID.models, status: 'retired' }, 'status'],
        ['models', { ...VALID.models, featured: true }, 'featured'],
        ['trims', { ...VALID.trims, basePrice: -1 }, 'basePrice'],
        ['trims', { ...VALID.trims, basePrice: 1.5 }, 'basePrice'],
        ['trims', { ...VALID.trims, basePrice: 2_147_483_647 }, 'basePrice'],
        ['categories', { ...VALID.categories, selection: 'any' }, 'selection'],
        [
            'categories',
            { ...VALID.categories, rendersIn3d: 'yes' },
            'rendersIn3d',
        ],
        [
            'categories',
            { ...VALID.categories, rendersIn3d: null },
            'rendersIn3d',
        ],
        ['options', { ...VALID.options, swatchHex: 'black' }, 'swatchHex'],
        [
            'options',
            { ...VALID.options, thumbnailUrl: 'http://x.example/a.png' },
            'thumbnailUrl',
        ],
        [
            `trims/${ID}/options`,
            { optionCode: 'paint-black', price: -5 },
            'price',
        ],
        ['rules', { ...VALID.rules, type: 'forbids' }, 'type'],
        ['rules', { ...VALID.rules, optionCode: 'Bad Code' }, 'optionCode'],
    ])(
        'POST %s rejects %j on %s with 400 (INV-01, BR-41)',
        async (resource, body, path) => {
            const res = await post(resource, body);
            expect(res.status).toBe(HttpStatus.BAD_REQUEST);
            expect(pathsOf(res)).toContain(path);
        },
    );

    it('trims cannot move to another model on PATCH (modelCode is not editable)', async () => {
        const res = await request(ctx.httpServer)
            .patch(`${API}/trims/${ID}`)
            .set('Cookie', `${ACCESS_COOKIE}=${access}`)
            .set('Origin', ORIGIN)
            .send({ modelCode: 'rs' });
        expect(res.status).toBe(HttpStatus.BAD_REQUEST);
        expect(pathsOf(res)).toContain('modelCode');
    });

    it('PATCH rejects null on a required field before touching data', async () => {
        const res = await request(ctx.httpServer)
            .patch(`${API}/models/${ID}`)
            .set('Cookie', `${ACCESS_COOKIE}=${access}`)
            .set('Origin', ORIGIN)
            .send({ name: null });
        expect(res.status).toBe(HttpStatus.BAD_REQUEST);
        expect(errorOf(res).details).toEqual({
            fields: [
                expect.objectContaining({ path: 'name', rule: 'isNotNull' }),
            ],
        });
    });

    it('a malformed id is 400 and a forged cursor is 400', async () => {
        const id = await request(ctx.httpServer)
            .get(`${API}/models/NOT-AN-ID`)
            .set('Cookie', `${ACCESS_COOKIE}=${access}`);
        const cursor = await request(ctx.httpServer)
            .get(`${API}/models`)
            .query({ cursor: 'Zm9yZ2Vk' })
            .set('Cookie', `${ACCESS_COOKIE}=${access}`);
        expect([id.status, cursor.status]).toEqual([
            HttpStatus.BAD_REQUEST,
            HttpStatus.BAD_REQUEST,
        ]);
        expect(pathsOf(cursor)).toEqual(['cursor']);
    });
});
